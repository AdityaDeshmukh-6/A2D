import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";

type PaymentMethod = "Cash" | "Card" | "Online";
type TabKey = "new-customer" | "live-data" | "bill" | "customer-data" | "income";
type IncomeFilter = "lifetime" | "last15" | "last30" | "month";
type SortOrder = "newest" | "oldest";

type ActiveCustomer = {
  id: string;
  name: string;
  address: string;
  purposeOfVisit: string;
  cameFrom: string;
  goingTo: string;
  roomNumber: number;
  checkInDate: string;
  aadharDataUrl: string;
  aadharFileName: string;
};

type BillRecord = {
  id: string;
  customerId: string;
  name: string;
  address: string;
  purposeOfVisit: string;
  cameFrom: string;
  goingTo: string;
  roomNumber: number;
  checkInDate: string;
  checkOutDate: string;
  totalDays: number;
  dailyRate: number;
  totalBill: number;
  amountReceived: number;
  paymentMethod: PaymentMethod;
  aadharDataUrl: string;
  aadharFileName: string;
  generatedAt: string;
};

type NewCustomerForm = {
  name: string;
  address: string;
  purposeOfVisit: string;
  cameFrom: string;
  goingTo: string;
  roomNumber: string;
  checkInDate: string;
  aadharDataUrl: string;
  aadharFileName: string;
};

const ROOM_COUNT = 10;
const ROOM_CAPACITY = 6;
const STORAGE_KEYS = {
  activeCustomers: "lodge-active-customers",
  billRecords: "lodge-bill-records",
} as const;

const tabs: Array<{ key: TabKey; label: string; shortLabel: string }> = [
  { key: "new-customer", label: "New Customer", shortLabel: "New" },
  { key: "live-data", label: "Live Data", shortLabel: "Live" },
  { key: "bill", label: "Bill", shortLabel: "Bill" },
  { key: "customer-data", label: "Customer Data", shortLabel: "Archive" },
  { key: "income", label: "Income", shortLabel: "Income" },
];

const initialForm = (): NewCustomerForm => ({
  name: "",
  address: "",
  purposeOfVisit: "",
  cameFrom: "",
  goingTo: "",
  roomNumber: "1",
  checkInDate: new Date().toISOString().slice(0, 10),
  aadharDataUrl: "",
  aadharFileName: "",
});

const paymentMethods: PaymentMethod[] = ["Cash", "Card", "Online"];

function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") {
    return fallback;
  }

  const saved = window.localStorage.getItem(key);

  if (!saved) {
    return fallback;
  }

  try {
    return JSON.parse(saved) as T;
  } catch {
    return fallback;
  }
}

function currency(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function displayDate(date: string) {
  if (!date) {
    return "-";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(date));
}

function daysBetween(checkInDate: string, checkOutDate: string) {
  const start = new Date(checkInDate);
  const end = new Date(checkOutDate);
  const diff = end.getTime() - start.getTime();

  if (Number.isNaN(diff) || diff < 0) {
    return 0;
  }

  return Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function formatBillText(bill: BillRecord) {
  return [
    "Lodge Stay Bill",
    "",
    `Name: ${bill.name}`,
    `Address: ${bill.address}`,
    `Purpose of Visit: ${bill.purposeOfVisit}`,
    `Came From: ${bill.cameFrom}`,
    `Going To: ${bill.goingTo}`,
    `Room Number: ${bill.roomNumber}`,
    `Check In: ${displayDate(bill.checkInDate)}`,
    `Check Out: ${displayDate(bill.checkOutDate)}`,
    `Total Days: ${bill.totalDays}`,
    `Rate Per Day: ${currency(bill.dailyRate)}`,
    `Payment Method: ${bill.paymentMethod}`,
    `Amount Received: ${currency(bill.amountReceived)}`,
    `Generated On: ${displayDate(bill.generatedAt)}`,
  ].join("\n");
}

function downloadBill(bill: BillRecord) {
  const textBlob = new Blob([formatBillText(bill)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(textBlob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${bill.name.toLowerCase().replace(/\s+/g, "-")}-bill.txt`;
  link.click();
  URL.revokeObjectURL(url);
}

function billMatchesFilter(record: BillRecord, filter: IncomeFilter, selectedMonth: string) {
  const generatedTime = new Date(record.generatedAt).getTime();
  const now = new Date();
  const today = now.getTime();
  const fifteenDaysAgo = today - 15 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgo = today - 30 * 24 * 60 * 60 * 1000;

  if (filter === "last15") {
    return generatedTime >= fifteenDaysAgo;
  }

  if (filter === "last30") {
    return generatedTime >= thirtyDaysAgo;
  }

  if (filter === "month") {
    return record.generatedAt.slice(0, 7) === selectedMonth;
  }

  return true;
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("new-customer");
  const [activeCustomers, setActiveCustomers] = useState<ActiveCustomer[]>(() =>
    readStorage<ActiveCustomer[]>(STORAGE_KEYS.activeCustomers, []),
  );
  const [billRecords, setBillRecords] = useState<BillRecord[]>(() =>
    readStorage<BillRecord[]>(STORAGE_KEYS.billRecords, []),
  );
  const [form, setForm] = useState<NewCustomerForm>(initialForm);
  const [formMessage, setFormMessage] = useState<string>("");
  const [selectedRoom, setSelectedRoom] = useState<number>(1);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [billRoom, setBillRoom] = useState<number>(1);
  const [billCustomerId, setBillCustomerId] = useState<string>("");
  const [checkOutDate, setCheckOutDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [dailyRate, setDailyRate] = useState<string>("1200");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Cash");
  const [billMessage, setBillMessage] = useState<string>("");
  const [lastGeneratedBill, setLastGeneratedBill] = useState<BillRecord | null>(null);
  const [archiveSearch, setArchiveSearch] = useState<string>("");
  const [archiveSort, setArchiveSort] = useState<SortOrder>("newest");
  const [incomeFilter, setIncomeFilter] = useState<IncomeFilter>("lifetime");
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7));

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.activeCustomers, JSON.stringify(activeCustomers));
  }, [activeCustomers]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.billRecords, JSON.stringify(billRecords));
  }, [billRecords]);

  const rooms = useMemo(
    () =>
      Array.from({ length: ROOM_COUNT }, (_, index) => {
        const roomNumber = index + 1;
        const occupants = activeCustomers.filter((customer) => customer.roomNumber === roomNumber);
        return {
          roomNumber,
          occupants,
        };
      }),
    [activeCustomers],
  );

  const selectedRoomData = rooms.find((room) => room.roomNumber === selectedRoom);

  useEffect(() => {
    const firstCustomer = selectedRoomData?.occupants[0];

    if (selectedRoomData && !selectedRoomData.occupants.some((customer) => customer.id === selectedCustomerId)) {
      setSelectedCustomerId(firstCustomer?.id ?? "");
    }
  }, [selectedCustomerId, selectedRoomData]);

  const billRoomOccupants = useMemo(
    () => activeCustomers.filter((customer) => customer.roomNumber === billRoom),
    [activeCustomers, billRoom],
  );

  useEffect(() => {
    if (!billRoomOccupants.some((customer) => customer.id === billCustomerId)) {
      setBillCustomerId(billRoomOccupants[0]?.id ?? "");
    }
  }, [billCustomerId, billRoomOccupants]);

  const selectedCustomer = activeCustomers.find((customer) => customer.id === selectedCustomerId) ?? null;
  const selectedBillCustomer = activeCustomers.find((customer) => customer.id === billCustomerId) ?? null;

  const occupiedRooms = rooms.filter((room) => room.occupants.length > 0).length;
  const currentGuests = activeCustomers.length;
  const lifetimeIncome = billRecords.reduce((sum, record) => sum + record.amountReceived, 0);

  const filteredBills = useMemo(() => {
    const search = archiveSearch.trim().toLowerCase();
    const sorted = [...billRecords].sort((a, b) => {
      const first = new Date(a.checkInDate).getTime();
      const second = new Date(b.checkInDate).getTime();
      return archiveSort === "newest" ? second - first : first - second;
    });

    if (!search) {
      return sorted;
    }

    return sorted.filter((record) => {
      const searchable = [
        record.name,
        record.roomNumber.toString(),
        record.checkInDate,
        record.checkOutDate,
        record.address,
      ]
        .join(" ")
        .toLowerCase();

      return searchable.includes(search);
    });
  }, [archiveSearch, archiveSort, billRecords]);

  const incomeRows = useMemo(
    () =>
      billRecords.filter((record) => billMatchesFilter(record, incomeFilter, selectedMonth)).sort((a, b) => {
        return new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime();
      }),
    [billRecords, incomeFilter, selectedMonth],
  );

  const incomeTotal = incomeRows.reduce((sum, record) => sum + record.amountReceived, 0);

  async function handleAadharUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const dataUrl = await fileToDataUrl(file);
    setForm((current) => ({
      ...current,
      aadharDataUrl: dataUrl,
      aadharFileName: file.name,
    }));
  }

  function handleFormChange(field: keyof NewCustomerForm, value: string) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function handleCustomerSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormMessage("");

    if (!form.aadharDataUrl) {
      setFormMessage("Please upload the guest Aadhar file before saving the entry.");
      return;
    }

    const roomNumber = Number(form.roomNumber);
    const roomGuests = activeCustomers.filter((customer) => customer.roomNumber === roomNumber);

    if (roomGuests.length >= ROOM_CAPACITY) {
      setFormMessage(`Room ${roomNumber} already has the maximum ${ROOM_CAPACITY} guests.`);
      return;
    }

    const newCustomer: ActiveCustomer = {
      id: crypto.randomUUID(),
      name: form.name.trim(),
      address: form.address.trim(),
      purposeOfVisit: form.purposeOfVisit.trim(),
      cameFrom: form.cameFrom.trim(),
      goingTo: form.goingTo.trim(),
      roomNumber,
      checkInDate: form.checkInDate,
      aadharDataUrl: form.aadharDataUrl,
      aadharFileName: form.aadharFileName,
    };

    setActiveCustomers((current) => [...current, newCustomer]);
    setSelectedRoom(roomNumber);
    setBillRoom(roomNumber);
    setActiveTab("live-data");
    setForm(initialForm());
    setFormMessage(`Entry saved for ${newCustomer.name} in room ${roomNumber}.`);
  }

  function handleGenerateBill() {
    setBillMessage("");

    if (!selectedBillCustomer) {
      setBillMessage("Choose a live customer from a room before generating the bill.");
      return;
    }

    const daysStayed = daysBetween(selectedBillCustomer.checkInDate, checkOutDate);
    const parsedRate = Number(dailyRate);

    if (!checkOutDate || daysStayed <= 0) {
      setBillMessage("Check out date must be on or after the guest check in date.");
      return;
    }

    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setBillMessage("Enter a valid daily room charge to calculate the bill.");
      return;
    }

    const totalBill = parsedRate * daysStayed;

    const record: BillRecord = {
      id: crypto.randomUUID(),
      customerId: selectedBillCustomer.id,
      name: selectedBillCustomer.name,
      address: selectedBillCustomer.address,
      purposeOfVisit: selectedBillCustomer.purposeOfVisit,
      cameFrom: selectedBillCustomer.cameFrom,
      goingTo: selectedBillCustomer.goingTo,
      roomNumber: selectedBillCustomer.roomNumber,
      checkInDate: selectedBillCustomer.checkInDate,
      checkOutDate,
      totalDays: daysStayed,
      dailyRate: parsedRate,
      totalBill,
      amountReceived: totalBill,
      paymentMethod,
      aadharDataUrl: selectedBillCustomer.aadharDataUrl,
      aadharFileName: selectedBillCustomer.aadharFileName,
      generatedAt: new Date().toISOString(),
    };

    setBillRecords((current) => [record, ...current]);
    setActiveCustomers((current) => current.filter((customer) => customer.id !== selectedBillCustomer.id));
    setLastGeneratedBill(record);
    setBillMessage(`Bill generated for ${record.name}. The room record is now moved to Customer Data.`);
    setActiveTab("customer-data");
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(244,173,76,0.24),_transparent_28%),linear-gradient(180deg,_#f7f1e6_0%,_#efe4d1_52%,_#e5d7c2_100%)] text-stone-900">
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col px-4 pb-28 pt-4 sm:max-w-6xl sm:px-6 sm:pb-12">
        <header className="overflow-hidden rounded-[2rem] border border-white/60 bg-stone-950 px-5 py-6 text-stone-50 shadow-[0_28px_80px_rgba(74,47,18,0.18)] sm:px-8">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-3">
              <p className="text-xs uppercase tracking-[0.28em] text-amber-300/80">Lodge Business Manager</p>
              <div className="space-y-2">
                <h1 className="font-serif text-3xl leading-none sm:text-5xl">Roombook</h1>
                <p className="max-w-2xl text-sm text-stone-300 sm:text-base">
                  Mobile-first lodge operations for guest entries, occupied rooms, billing, archived records, and income tracking.
                </p>
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-right backdrop-blur-sm">
              <p className="text-[0.65rem] uppercase tracking-[0.24em] text-stone-400">Today</p>
              <p className="mt-1 text-sm font-medium text-amber-200">{displayDate(new Date().toISOString())}</p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-white/6 p-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-400">Current Guests</p>
              <p className="mt-2 text-2xl font-semibold text-white">{currentGuests}</p>
            </div>
            <div className="rounded-2xl bg-white/6 p-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-400">Occupied Rooms</p>
              <p className="mt-2 text-2xl font-semibold text-white">{occupiedRooms}/10</p>
            </div>
            <div className="rounded-2xl bg-white/6 p-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-400">Lifetime Income</p>
              <p className="mt-2 text-lg font-semibold text-white">{currency(lifetimeIncome)}</p>
            </div>
          </div>
        </header>

        <nav className="mt-4 hidden grid-cols-5 gap-2 rounded-[1.75rem] border border-stone-200/80 bg-white/70 p-2 shadow-[0_16px_50px_rgba(76,47,16,0.08)] backdrop-blur-sm sm:grid">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`rounded-2xl px-3 py-3 text-sm font-medium transition ${
                  isActive
                    ? "bg-stone-950 text-white shadow-[0_12px_28px_rgba(33,22,10,0.18)]"
                    : "bg-transparent text-stone-600 hover:bg-stone-100"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <main className="mt-4 flex-1 space-y-4">
          {activeTab === "new-customer" && (
            <section className="rounded-[2rem] border border-white/70 bg-white/72 p-5 shadow-[0_16px_50px_rgba(81,48,18,0.10)] backdrop-blur-sm sm:p-7">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.28em] text-stone-500">Task 1</p>
                  <h2 className="mt-2 text-2xl font-semibold text-stone-950">New Customer Entry</h2>
                </div>
                <div className="rounded-2xl bg-amber-100 px-3 py-2 text-xs font-medium text-amber-900">
                  Room capacity: {ROOM_CAPACITY}
                </div>
              </div>

              <form className="mt-6 space-y-4" onSubmit={handleCustomerSubmit}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Guest Name</span>
                    <input
                      required
                      value={form.name}
                      onChange={(event) => handleFormChange("name", event.target.value)}
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                      placeholder="Full name"
                    />
                  </label>
                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Room Number</span>
                    <select
                      required
                      value={form.roomNumber}
                      onChange={(event) => handleFormChange("roomNumber", event.target.value)}
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                    >
                      {rooms.map((room) => (
                        <option key={room.roomNumber} value={room.roomNumber}>
                          Room {room.roomNumber} ({room.occupants.length}/{ROOM_CAPACITY})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="space-y-2">
                  <span className="text-sm font-medium text-stone-700">Address</span>
                  <textarea
                    required
                    value={form.address}
                    onChange={(event) => handleFormChange("address", event.target.value)}
                    className="min-h-24 w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                    placeholder="Customer address"
                  />
                </label>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Purpose of Visit</span>
                    <input
                      required
                      value={form.purposeOfVisit}
                      onChange={(event) => handleFormChange("purposeOfVisit", event.target.value)}
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                      placeholder="Business, family trip, medical visit"
                    />
                  </label>
                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Check In Date</span>
                    <input
                      required
                      type="date"
                      value={form.checkInDate}
                      onChange={(event) => handleFormChange("checkInDate", event.target.value)}
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Came From</span>
                    <input
                      required
                      value={form.cameFrom}
                      onChange={(event) => handleFormChange("cameFrom", event.target.value)}
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                      placeholder="Origin city"
                    />
                  </label>
                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Going To</span>
                    <input
                      required
                      value={form.goingTo}
                      onChange={(event) => handleFormChange("goingTo", event.target.value)}
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                      placeholder="Next destination"
                    />
                  </label>
                </div>

                <label className="space-y-2">
                  <span className="text-sm font-medium text-stone-700">Aadhar Card Photo / PDF</span>
                  <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 p-4">
                    <input
                      required
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleAadharUpload}
                      className="block w-full text-sm text-stone-600 file:mr-4 file:rounded-full file:border-0 file:bg-stone-950 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white"
                    />
                    <p className="mt-2 text-xs text-stone-500">
                      Uploaded file: {form.aadharFileName || "No file selected yet"}
                    </p>
                  </div>
                </label>

                {formMessage ? (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{formMessage}</div>
                ) : null}

                <button
                  type="submit"
                  className="w-full rounded-[1.35rem] bg-stone-950 px-5 py-4 text-sm font-semibold uppercase tracking-[0.14em] text-white shadow-[0_16px_36px_rgba(32,20,8,0.18)] transition hover:bg-stone-800"
                >
                  Save Customer Entry
                </button>
              </form>
            </section>
          )}

          {activeTab === "live-data" && (
            <section className="space-y-4">
              <div className="rounded-[2rem] border border-white/70 bg-white/72 p-5 shadow-[0_16px_50px_rgba(81,48,18,0.10)] backdrop-blur-sm sm:p-7">
                <p className="text-xs uppercase tracking-[0.28em] text-stone-500">Task 2</p>
                <div className="mt-2 flex items-center justify-between gap-4">
                  <h2 className="text-2xl font-semibold text-stone-950">Live Room Data</h2>
                  <p className="text-sm text-stone-500">Green means occupied, red means empty.</p>
                </div>

                <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {rooms.map((room) => {
                    const occupied = room.occupants.length > 0;
                    return (
                      <button
                        key={room.roomNumber}
                        type="button"
                        onClick={() => setSelectedRoom(room.roomNumber)}
                        className={`rounded-[1.6rem] border px-4 py-4 text-left transition ${
                          selectedRoom === room.roomNumber
                            ? "border-stone-950 shadow-[0_14px_30px_rgba(36,25,12,0.14)]"
                            : "border-transparent"
                        } ${occupied ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"}`}
                      >
                        <p className="text-xs uppercase tracking-[0.18em] text-white/70">Room</p>
                        <p className="mt-2 text-2xl font-semibold">{room.roomNumber}</p>
                        <p className="mt-2 text-sm text-white/85">{room.occupants.length} guest(s)</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-[0.95fr_1.05fr]">
                <div className="rounded-[2rem] border border-white/70 bg-white/72 p-5 shadow-[0_16px_50px_rgba(81,48,18,0.10)] backdrop-blur-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Occupants</p>
                      <h3 className="mt-2 text-xl font-semibold text-stone-950">Room {selectedRoom}</h3>
                    </div>
                    <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-700">
                      {selectedRoomData?.occupants.length ?? 0}/{ROOM_CAPACITY}
                    </span>
                  </div>

                  <div className="mt-5 space-y-3">
                    {selectedRoomData?.occupants.length ? (
                      selectedRoomData.occupants.map((customer) => {
                        const active = customer.id === selectedCustomerId;
                        return (
                          <button
                            key={customer.id}
                            type="button"
                            onClick={() => setSelectedCustomerId(customer.id)}
                            className={`flex w-full items-center justify-between rounded-[1.35rem] px-4 py-4 text-left transition ${
                              active ? "bg-stone-950 text-white" : "bg-stone-100 text-stone-800 hover:bg-stone-200"
                            }`}
                          >
                            <div>
                              <p className="text-sm font-medium">{customer.name}</p>
                              <p className={`mt-1 text-xs ${active ? "text-stone-300" : "text-stone-500"}`}>
                                Check in {displayDate(customer.checkInDate)}
                              </p>
                            </div>
                            <span className={`text-xs ${active ? "text-amber-300" : "text-stone-400"}`}>Open</span>
                          </button>
                        );
                      })
                    ) : (
                      <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-8 text-center text-sm text-stone-500">
                        No active customer in this room yet.
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-[2rem] border border-white/70 bg-white/72 p-5 shadow-[0_16px_50px_rgba(81,48,18,0.10)] backdrop-blur-sm">
                  <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Guest Detail</p>
                  {selectedCustomer ? (
                    <div className="mt-4 space-y-4">
                      <div className="rounded-[1.7rem] bg-stone-950 p-5 text-white">
                        <p className="text-xs uppercase tracking-[0.24em] text-stone-400">Current Guest</p>
                        <h3 className="mt-2 text-2xl font-semibold">{selectedCustomer.name}</h3>
                        <p className="mt-2 text-sm text-stone-300">Room {selectedCustomer.roomNumber}</p>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-[1.3rem] bg-stone-100 p-4">
                          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Purpose</p>
                          <p className="mt-2 text-sm font-medium text-stone-900">{selectedCustomer.purposeOfVisit}</p>
                        </div>
                        <div className="rounded-[1.3rem] bg-stone-100 p-4">
                          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Check In</p>
                          <p className="mt-2 text-sm font-medium text-stone-900">{displayDate(selectedCustomer.checkInDate)}</p>
                        </div>
                      </div>

                      <div className="space-y-3 rounded-[1.5rem] bg-stone-100 p-4 text-sm text-stone-700">
                        <p>
                          <span className="font-semibold text-stone-900">Address:</span> {selectedCustomer.address}
                        </p>
                        <p>
                          <span className="font-semibold text-stone-900">Came From:</span> {selectedCustomer.cameFrom}
                        </p>
                        <p>
                          <span className="font-semibold text-stone-900">Going To:</span> {selectedCustomer.goingTo}
                        </p>
                        <p>
                          <span className="font-semibold text-stone-900">Aadhar File:</span> {selectedCustomer.aadharFileName}
                        </p>
                      </div>

                      <a
                        href={selectedCustomer.aadharDataUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex rounded-full bg-amber-500 px-4 py-2 text-sm font-medium text-stone-950 transition hover:bg-amber-400"
                      >
                        Open Aadhar File
                      </a>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-10 text-center text-sm text-stone-500">
                      Select a room and tap a guest name to view their entry details.
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {activeTab === "bill" && (
            <section className="grid gap-4 sm:grid-cols-[1fr_0.95fr]">
              <div className="rounded-[2rem] border border-white/70 bg-white/72 p-5 shadow-[0_16px_50px_rgba(81,48,18,0.10)] backdrop-blur-sm sm:p-7">
                <p className="text-xs uppercase tracking-[0.28em] text-stone-500">Task 3</p>
                <h2 className="mt-2 text-2xl font-semibold text-stone-950">Generate Customer Bill</h2>

                <div className="mt-6 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="space-y-2">
                      <span className="text-sm font-medium text-stone-700">Select Room</span>
                      <select
                        value={billRoom}
                        onChange={(event) => setBillRoom(Number(event.target.value))}
                        className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                      >
                        {rooms.map((room) => (
                          <option key={room.roomNumber} value={room.roomNumber}>
                            Room {room.roomNumber} - {room.occupants.length ? `${room.occupants.length} live guest(s)` : "Empty"}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-2">
                      <span className="text-sm font-medium text-stone-700">Select Customer</span>
                      <select
                        value={billCustomerId}
                        onChange={(event) => setBillCustomerId(event.target.value)}
                        className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                      >
                        {billRoomOccupants.length ? (
                          billRoomOccupants.map((customer) => (
                            <option key={customer.id} value={customer.id}>
                              {customer.name}
                            </option>
                          ))
                        ) : (
                          <option value="">No customer in this room</option>
                        )}
                      </select>
                    </label>
                  </div>

                  <div className="rounded-[1.5rem] bg-stone-100 p-4 text-sm text-stone-700">
                    <p>
                      <span className="font-semibold text-stone-900">Check In Date:</span>{" "}
                      {selectedBillCustomer ? displayDate(selectedBillCustomer.checkInDate) : "-"}
                    </p>
                    <p className="mt-2">
                      <span className="font-semibold text-stone-900">Guest Address:</span>{" "}
                      {selectedBillCustomer?.address || "-"}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="space-y-2">
                      <span className="text-sm font-medium text-stone-700">Check Out Date</span>
                      <input
                        type="date"
                        value={checkOutDate}
                        onChange={(event) => setCheckOutDate(event.target.value)}
                        className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                      />
                    </label>
                    <label className="space-y-2">
                      <span className="text-sm font-medium text-stone-700">Amount Charged Per Day</span>
                      <input
                        type="number"
                        min="1"
                        value={dailyRate}
                        onChange={(event) => setDailyRate(event.target.value)}
                        className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                      />
                    </label>
                  </div>

                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Payment Method</span>
                    <div className="grid grid-cols-3 gap-3">
                      {paymentMethods.map((method) => {
                        const active = paymentMethod === method;
                        return (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`rounded-2xl px-3 py-3 text-sm font-medium transition ${
                              active ? "bg-stone-950 text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                            }`}
                          >
                            {method}
                          </button>
                        );
                      })}
                    </div>
                  </label>

                  <div className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Calculated Summary</p>
                    <div className="mt-3 flex items-center justify-between text-sm text-stone-700">
                      <span>Total Days</span>
                      <span className="font-semibold text-stone-950">
                        {selectedBillCustomer ? daysBetween(selectedBillCustomer.checkInDate, checkOutDate) : 0}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-sm text-stone-700">
                      <span>Total Bill</span>
                      <span className="font-semibold text-stone-950">
                        {currency(
                          (selectedBillCustomer ? daysBetween(selectedBillCustomer.checkInDate, checkOutDate) : 0) *
                            (Number(dailyRate) || 0),
                        )}
                      </span>
                    </div>
                  </div>

                  {billMessage ? (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{billMessage}</div>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleGenerateBill}
                    className="w-full rounded-[1.35rem] bg-stone-950 px-5 py-4 text-sm font-semibold uppercase tracking-[0.14em] text-white shadow-[0_16px_36px_rgba(32,20,8,0.18)] transition hover:bg-stone-800"
                  >
                    Generate Bill And Move To Customer Data
                  </button>
                </div>
              </div>

              <div className="rounded-[2rem] border border-white/70 bg-white/72 p-5 shadow-[0_16px_50px_rgba(81,48,18,0.10)] backdrop-blur-sm sm:p-7">
                <p className="text-xs uppercase tracking-[0.28em] text-stone-500">Bill Preview</p>
                {lastGeneratedBill ? (
                  <div className="mt-4 space-y-4">
                    <div className="rounded-[1.7rem] bg-stone-950 p-5 text-white">
                      <p className="text-xs uppercase tracking-[0.24em] text-stone-400">Latest Generated</p>
                      <h3 className="mt-2 text-2xl font-semibold">{lastGeneratedBill.name}</h3>
                      <p className="mt-2 text-sm text-stone-300">Room {lastGeneratedBill.roomNumber}</p>
                    </div>

                    <div className="space-y-3 rounded-[1.5rem] bg-stone-100 p-4 text-sm text-stone-700">
                      <p>
                        <span className="font-semibold text-stone-900">Address:</span> {lastGeneratedBill.address}
                      </p>
                      <p>
                        <span className="font-semibold text-stone-900">Purpose:</span> {lastGeneratedBill.purposeOfVisit}
                      </p>
                      <p>
                        <span className="font-semibold text-stone-900">Travel:</span> {lastGeneratedBill.cameFrom} to {lastGeneratedBill.goingTo}
                      </p>
                      <p>
                        <span className="font-semibold text-stone-900">Stay:</span> {displayDate(lastGeneratedBill.checkInDate)} to {displayDate(lastGeneratedBill.checkOutDate)}
                      </p>
                      <p>
                        <span className="font-semibold text-stone-900">Days:</span> {lastGeneratedBill.totalDays}
                      </p>
                      <p>
                        <span className="font-semibold text-stone-900">Payment:</span> {lastGeneratedBill.paymentMethod}
                      </p>
                      <p>
                        <span className="font-semibold text-stone-900">Total Bill:</span> {currency(lastGeneratedBill.totalBill)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => downloadBill(lastGeneratedBill)}
                      className="w-full rounded-[1.25rem] bg-amber-500 px-4 py-3 text-sm font-semibold text-stone-950 transition hover:bg-amber-400"
                    >
                      Download Bill As Text
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-10 text-center text-sm text-stone-500">
                    Generate a bill to see the latest customer summary here.
                  </div>
                )}
              </div>
            </section>
          )}

          {activeTab === "customer-data" && (
            <section className="rounded-[2rem] border border-white/70 bg-white/72 p-5 shadow-[0_16px_50px_rgba(81,48,18,0.10)] backdrop-blur-sm sm:p-7">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.28em] text-stone-500">Task 4</p>
                  <h2 className="mt-2 text-2xl font-semibold text-stone-950">Customer Data Archive</h2>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Search</span>
                    <input
                      value={archiveSearch}
                      onChange={(event) => setArchiveSearch(event.target.value)}
                      placeholder="Name, room, check in, check out"
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                    />
                  </label>
                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Sort</span>
                    <select
                      value={archiveSort}
                      onChange={(event) => setArchiveSort(event.target.value as SortOrder)}
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                    >
                      <option value="newest">Newest to oldest</option>
                      <option value="oldest">Oldest to newest</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="mt-6 overflow-hidden rounded-[1.75rem] border border-stone-200">
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-stone-950 text-stone-200">
                      <tr>
                        <th className="px-4 py-4 font-medium">Guest</th>
                        <th className="px-4 py-4 font-medium">Room</th>
                        <th className="px-4 py-4 font-medium">Check In</th>
                        <th className="px-4 py-4 font-medium">Check Out</th>
                        <th className="px-4 py-4 font-medium">Bill</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200 bg-white">
                      {filteredBills.length ? (
                        filteredBills.map((bill) => (
                          <tr key={bill.id}>
                            <td className="px-4 py-4 align-top">
                              <p className="font-medium text-stone-900">{bill.name}</p>
                              <p className="mt-1 text-xs text-stone-500">{bill.paymentMethod}</p>
                            </td>
                            <td className="px-4 py-4 text-stone-700">Room {bill.roomNumber}</td>
                            <td className="px-4 py-4 text-stone-700">{displayDate(bill.checkInDate)}</td>
                            <td className="px-4 py-4 text-stone-700">{displayDate(bill.checkOutDate)}</td>
                            <td className="px-4 py-4">
                              <div className="flex flex-col gap-2 sm:flex-row">
                                <button
                                  type="button"
                                  onClick={() => setLastGeneratedBill(bill)}
                                  className="rounded-full bg-stone-100 px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-200"
                                >
                                  View
                                </button>
                                <button
                                  type="button"
                                  onClick={() => downloadBill(bill)}
                                  className="rounded-full bg-amber-500 px-3 py-2 text-xs font-medium text-stone-950 transition hover:bg-amber-400"
                                >
                                  Download
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-stone-500">
                            No archived records found. Generate bills to build your customer history.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {lastGeneratedBill ? (
                <div className="mt-6 rounded-[1.75rem] bg-stone-950 p-5 text-white">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.22em] text-stone-400">Selected Bill</p>
                      <h3 className="mt-2 text-2xl font-semibold">{lastGeneratedBill.name}</h3>
                    </div>
                    <div className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-amber-200">
                      Room {lastGeneratedBill.roomNumber}
                    </div>
                  </div>

                  <div className="mt-5 grid gap-3 text-sm text-stone-300 sm:grid-cols-2">
                    <p>
                      <span className="font-semibold text-white">Stay:</span> {displayDate(lastGeneratedBill.checkInDate)} to {displayDate(lastGeneratedBill.checkOutDate)}
                    </p>
                    <p>
                      <span className="font-semibold text-white">Total Bill:</span> {currency(lastGeneratedBill.totalBill)}
                    </p>
                    <p>
                      <span className="font-semibold text-white">Purpose:</span> {lastGeneratedBill.purposeOfVisit}
                    </p>
                    <p>
                      <span className="font-semibold text-white">Payment:</span> {lastGeneratedBill.paymentMethod}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                    <a
                      href={lastGeneratedBill.aadharDataUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full bg-white px-4 py-2 text-center text-sm font-medium text-stone-950 transition hover:bg-stone-100"
                    >
                      Open Aadhar File
                    </a>
                    <button
                      type="button"
                      onClick={() => downloadBill(lastGeneratedBill)}
                      className="rounded-full bg-amber-500 px-4 py-2 text-sm font-medium text-stone-950 transition hover:bg-amber-400"
                    >
                      Download Bill Copy
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          )}

          {activeTab === "income" && (
            <section className="rounded-[2rem] border border-white/70 bg-white/72 p-5 shadow-[0_16px_50px_rgba(81,48,18,0.10)] backdrop-blur-sm sm:p-7">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.28em] text-stone-500">Task 5</p>
                  <h2 className="mt-2 text-2xl font-semibold text-stone-950">Income Ledger</h2>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                  <label className="space-y-2">
                    <span className="text-sm font-medium text-stone-700">Filter</span>
                    <select
                      value={incomeFilter}
                      onChange={(event) => setIncomeFilter(event.target.value as IncomeFilter)}
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                    >
                      <option value="lifetime">Total lifetime</option>
                      <option value="last15">Last 15 days</option>
                      <option value="last30">Last month</option>
                      <option value="month">Particular month</option>
                    </select>
                  </label>
                  {incomeFilter === "month" ? (
                    <label className="space-y-2">
                      <span className="text-sm font-medium text-stone-700">Month</span>
                      <input
                        type="month"
                        value={selectedMonth}
                        onChange={(event) => setSelectedMonth(event.target.value)}
                        className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 outline-none transition focus:border-amber-500 focus:bg-white"
                      />
                    </label>
                  ) : null}
                </div>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <div className="rounded-[1.5rem] bg-stone-950 p-4 text-white">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-400">Current View Total</p>
                  <p className="mt-3 text-2xl font-semibold">{currency(incomeTotal)}</p>
                </div>
                <div className="rounded-[1.5rem] bg-stone-100 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total Transactions</p>
                  <p className="mt-3 text-2xl font-semibold text-stone-950">{incomeRows.length}</p>
                </div>
                <div className="rounded-[1.5rem] bg-stone-100 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Lifetime Income</p>
                  <p className="mt-3 text-2xl font-semibold text-stone-950">{currency(lifetimeIncome)}</p>
                </div>
              </div>

              <div className="mt-6 overflow-hidden rounded-[1.75rem] border border-stone-200">
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-stone-950 text-stone-200">
                      <tr>
                        <th className="px-4 py-4 font-medium">S.No.</th>
                        <th className="px-4 py-4 font-medium">Date</th>
                        <th className="px-4 py-4 font-medium">Room</th>
                        <th className="px-4 py-4 font-medium">Amount Received</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200 bg-white">
                      {incomeRows.length ? (
                        incomeRows.map((record, index) => (
                          <tr key={record.id}>
                            <td className="px-4 py-4 text-stone-700">{index + 1}</td>
                            <td className="px-4 py-4 text-stone-700">{displayDate(record.generatedAt)}</td>
                            <td className="px-4 py-4 text-stone-700">Room {record.roomNumber}</td>
                            <td className="px-4 py-4 font-medium text-stone-950">{currency(record.amountReceived)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="px-4 py-10 text-center text-stone-500">
                            No income data available for the selected period.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot className="bg-amber-100 text-stone-950">
                      <tr>
                        <td colSpan={3} className="px-4 py-4 font-semibold uppercase tracking-[0.12em]">
                          Total Amount Earned
                        </td>
                        <td className="px-4 py-4 font-semibold">{currency(incomeTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </section>
          )}
        </main>

        <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-md px-4 pb-4 sm:hidden">
          <div className="grid grid-cols-5 gap-2 rounded-[1.8rem] border border-stone-200/70 bg-white/90 p-2 shadow-[0_20px_55px_rgba(58,34,13,0.18)] backdrop-blur-sm">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`rounded-[1.1rem] px-2 py-3 text-[0.7rem] font-semibold uppercase tracking-[0.12em] transition ${
                    isActive ? "bg-stone-950 text-white" : "text-stone-500"
                  }`}
                >
                  {tab.shortLabel}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
