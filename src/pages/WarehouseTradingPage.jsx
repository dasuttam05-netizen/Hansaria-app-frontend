import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import API from "./axiosInstance";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FaFilePdf, FaWhatsapp } from "react-icons/fa";
import PageBackCloseActions from "../components/PageBackCloseActions";
import WarehouseTradingHeader from "./WarehouseTradingHeader";
import WarehouseVoucherPanel from "./WarehouseVoucherPanel";
import SaleExcelImportReviewModal from "./SaleExcelImportReviewModal";
import WarehouseReportPanel from "./WarehouseReportPanel";
import WarehouseReportTable from "./WarehouseReportTable";
import WarehouseBillWisePanel from "./WarehouseBillWisePanel";
import WarehouseAdjustModal from "./WarehouseAdjustModal";
import WarehouseSaleDeductionModal from "./WarehouseSaleDeductionModal";
import WarehouseSalePreviewModal from "./WarehouseSalePreviewModal";
import WarehousePurchasePreviewModal from "./WarehousePurchasePreviewModal";
import WarehouseVoucherTable from "./WarehouseVoucherTable";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { hasPermission, loadSession } from "../utils/auth";
import { consigneeHasBuyer, getConsigneeBuyerIds } from "../utils/consigneeBuyers";
import { buildSalePurchaseTag, filterAvailablePurchaseTags } from "./salePurchaseTagging";

const defaultForm = () => ({
  voucher_no: "",
  bill_no: "",
  date: new Date().toISOString().slice(0, 10),
  payment_mode: "on_account",
  bill_date: new Date().toISOString().slice(0, 10),
  unloading_date: "",
  due_days: "",
  add_qty: "",
  sale_type: "direct",
  warehouse_id: "",
  buyer_id: "",
  farmer_id: "",
  company_id: "",
  company_account_id: "",
  consignee_id: "",
  product_id: "",
  po_no: "",
  due_date: "",
  direct_purchase_rate: "",
  direct_purchase_amount: "",
  against_purchase_enabled: false,
  against_purchase_farmer_id: "",
  reference_type: "",
  reference_id: "",
  lorry_no: "",
  employee_id: "",
  location_id: "",
  quantity: "",
  shortage_quantity: "",
  unloading_qty: "",
  rate: "",
  amount: "",
  claim_amount: "",
  additional_amount: "",
  other_deduction: "",
  cd_percent: "",
  cd_amount: "",
  adjustment_amount: "",
  tds_amount: "",
  net_amount: "",
  net_receivable_amount: "",
  fifo_rate: "",
  fifo_amount: "",
  packet: "",
  gross_weight: "",
  tare_weight: "",
  dhalta: "",
  less_bags_weight: "",
  moisture: "",
  dunki: "",
  fungus: "",
  discolour: "",
  others: "",
  transport_charge: "",
  net_weight: "",
  bags_claim: "",
  labour: "",
  total_deduct_amount: "",
  total_qty: "",
  total_deduction: "",
  net_amount_payable: "",
  round_off: "",
  gst_percent: "",
  gst_type: "none",
  cgst_percent: "",
  sgst_percent: "",
  igst_percent: "",
  gst_amount: "",
  taxable_amount: "",
  grand_total: "",
  debit_account: "",
  credit_account: "",
  description: "",
  journey_note: "",
  journey_token: "",
  reject_qty: "",
});

const toNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeGstState = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const calculateGst = (taxableAmount, gstPercent, supplierState, partyState) => {
  const taxable = Math.max(toNumber(taxableAmount), 0);
  const rate = Math.max(toNumber(gstPercent), 0);
  const supplier = normalizeGstState(supplierState);
  const party = normalizeGstState(partyState);
  const sameState = Boolean(supplier && party && supplier === party);
  const stateReady = Boolean(supplier && party);
  const gstAmount = rate > 0
    ? Number((taxable * rate / 100).toFixed(2))
    : 0;

  if (!rate) {
    return {
      gstPercent: 0,
      gstType: "none",
      cgstPercent: 0,
      sgstPercent: 0,
      igstPercent: 0,
      gstAmount: 0,
      taxableAmount: Number(taxable.toFixed(2)),
      grandTotal: Number(taxable.toFixed(2)),
      sameState,
      stateReady,
      label: "GST NOT SET",
    };
  }

  if (!stateReady) {
    return {
      gstPercent: rate,
      gstType: "state_not_set",
      cgstPercent: 0,
      sgstPercent: 0,
      igstPercent: 0,
      gstAmount,
      taxableAmount: Number(taxable.toFixed(2)),
      grandTotal: Number((taxable + gstAmount).toFixed(2)),
      sameState: false,
      stateReady: false,
      label: `STATE NOT SET @ ${rate.toFixed(2)}%`,
    };
  }

  if (sameState) {
    const half = Number((rate / 2).toFixed(2));
    return {
      gstPercent: rate,
      gstType: "cgst_sgst",
      cgstPercent: half,
      sgstPercent: half,
      igstPercent: 0,
      gstAmount,
      taxableAmount: Number(taxable.toFixed(2)),
      grandTotal: Number((taxable + gstAmount).toFixed(2)),
      sameState: true,
      stateReady: true,
      label: `CGST ${half.toFixed(2)}% + SGST ${half.toFixed(2)}%`,
    };
  }

  return {
    gstPercent: rate,
    gstType: "igst",
    cgstPercent: 0,
    sgstPercent: 0,
    igstPercent: rate,
    gstAmount,
    taxableAmount: Number(taxable.toFixed(2)),
    grandTotal: Number((taxable + gstAmount).toFixed(2)),
    sameState: false,
    stateReady: true,
    label: `IGST ${rate.toFixed(2)}%`,
  };
};

const normalizePaymentMode = (value) => {
  const normalized = String(value || "").trim().toLowerCase();
  if (["advance", "advance_payment"].includes(normalized)) return "advance";
  if (["new_reference", "new reference", "newref", "new-ref", "reference"].includes(normalized)) return "new_reference";
  if (["against", "against_purchase", "purchase", "bill", "billwise"].includes(normalized)) return "against";
  if (["on_account", "on-account", "account"].includes(normalized)) return "on_account";
  return "on_account";
};

const getPaymentReferenceType = (mode) => {
  switch (mode) {
    case "advance":
      return "advance";
    case "new_reference":
      return "new_reference";
    case "against":
      return "purchase";
    default:
      return "on_account";
  }
};

const inferPaymentMode = (voucher) => {
  const explicitMode = String(voucher?.payment_mode || voucher?.mode || voucher?.reference_type || "").trim().toLowerCase();
  if (["advance", "advance_payment"].includes(explicitMode)) return "advance";
  if (["new_reference", "new reference", "newref", "new-ref", "reference"].includes(explicitMode)) return "new_reference";
  if (["against", "against_purchase", "purchase", "bill", "billwise"].includes(explicitMode)) return "against";
  if (Array.isArray(voucher?.adjustments) && voucher.adjustments.length > 0) return "against";
  return "on_account";
};

const getRecordId = (value) => {
  if (value === undefined || value === null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  return String(value._id || value.id || value.purchase_id || "").trim();
};
const formatDecimal4 = (value) => toNumber(value).toFixed(4);
const formatMoney = (value) => toNumber(value).toFixed(2);
const titleCase = (value) =>
  String(value || "")
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
const formatLedgerDate = (value) => {
  const raw = String(value || "").trim();
  const datePart = raw.includes("T") ? raw.split("T")[0] : raw;
  const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return `${match[3]}-${match[2]}-${match[1]}`;
  return raw || "-";
};

const buildJourneyToken = () => {
  const stamp = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `JNY-${stamp}-${rand}`;
};

const diffDays = (start, end) => {
  const s = String(start || "").trim();
  const e = String(end || "").trim();
  if (!s || !e) return 0;
  const startDate = new Date(`${(s.includes("T") ? s.split("T")[0] : s)}T00:00:00Z`);
  const endDate = new Date(`${(e.includes("T") ? e.split("T")[0] : e)}T00:00:00Z`);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return 0;
  return Math.max(0, Math.floor((endDate - startDate) / (1000 * 60 * 60 * 24)));
};

const getArrowFocusableInputs = (root) =>
  Array.from(
    root.querySelectorAll("input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled])")
  ).filter((element) => {
    const style = window.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden";
  });

const buildLookupMap = (rows) => {
  const map = new Map();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    [row?.id, row?._id, row?.legacy_id]
      .filter((value) => value !== undefined && value !== null && String(value).trim())
      .forEach((value) => map.set(String(value).trim(), row));
  });
  return map;
};

const PAGE_SIZE = 15;

const purchaseDeductionFields = [
  { key: "less_bags_weight", label: "Less Bags Weight" },
  { key: "moisture", label: "Moisture" },
  { key: "dunki", label: "Dunki" },
  { key: "fungus", label: "Fungus" },
  { key: "discolour", label: "Discolour" },
  { key: "others", label: "Others" },
];

const purchaseParticulars = [
  { key: "product_id", label: "Product Name", type: "product" },
  { key: "packet", label: "Packet" },
  { key: "gross_weight", label: "Gross Weight" },
  { key: "tare_weight", label: "Tear Weight" },
  { key: "dhalta", label: "Dhalta" },
  ...purchaseDeductionFields,
  { key: "net_weight", label: "Net Weight", readOnly: true },
];

const paymentModeOptions = [
  { value: "on_account", label: "On Account", description: "Post as a normal party account entry with no purchase bill adjustment." },
  { value: "advance", label: "Advance", description: "Record an advance payment without linking it to purchase bills." },
  { value: "new_reference", label: "New Reference", description: "Save a reference note for special-purpose payments." },
  { value: "against", label: "Against Purchase Bills", description: "Match the payment against outstanding purchase bills exactly." },
];

function formReducer(state, action) {
  if (typeof action === "function") {
    return action(state);
  }
  if (action && action.type === "merge") {
    return { ...state, ...action.payload };
  }
  if (action && action.type === "reset") {
    return defaultForm();
  }
  if (action && action.type === "replace") {
    return action.payload;
  }
  return state;
}

const reportUiInitialState = {
  reportPage: 1,
  reportFilters: {
    farmer_id: "",
    company_account_id: "",
    warehouse_id: "",
    sale_buyer_id: "",
    sale_company_account_id: "",
    sale_journey_token: "",
    sale_lorry_no: "",
    sale_bill_no: "",
    details_of_deduction: false,
    profit_loss_mode: "direct",
    profit_from_date: "",
    profit_to_date: "",
    profit_location_id: "",
    profit_employee_id: "",
    profit_farmer_id: "",
  },
  saleFollowupFilter: "all",
  selectedLedgerBillId: "",
  selectedSaleLedgerBillId: "",
  showPurchaseBillWise: false,
  showSaleBillWise: false,
};

function reportUiReducer(state, action) {
  switch (action.type) {
    case "set_report_page":
      return { ...state, reportPage: action.value };
    case "set_report_filters":
      return { ...state, reportFilters: action.value };
    case "set_sale_followup_filter":
      return { ...state, saleFollowupFilter: action.value };
    case "set_selected_ledger_bill_id":
      return { ...state, selectedLedgerBillId: action.value };
    case "set_selected_sale_ledger_bill_id":
      return { ...state, selectedSaleLedgerBillId: action.value };
    case "set_show_purchase_bill_wise":
      return { ...state, showPurchaseBillWise: action.value };
    case "set_show_sale_bill_wise":
      return { ...state, showSaleBillWise: action.value };
    default:
      return state;
  }
}

export default function WarehouseTradingPage() {
  const { user } = loadSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(null);
  const [activeVoucherType, setActiveVoucherType] = useState("purchase");
  const [activeReport, setActiveReport] = useState("sale");
  const [profitLossDownloadType, setProfitLossDownloadType] = useState("xlsx");

  const [warehouses, setWarehouses] = useState([]);
  const [farmers, setFarmers] = useState([]);
  const [accountFarmers, setAccountFarmers] = useState([]);
  const [pendingReceiptBuyers, setPendingReceiptBuyers] = useState([]);
  const [paymentWarehouses, setPaymentWarehouses] = useState([]);
  const [buyerNames, setBuyerNames] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [companyAccounts, setCompanyAccounts] = useState([]);
  const [consignees, setConsignees] = useState([]);
  const [products, setProducts] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [locations, setLocations] = useState([]);

  const [formData, setFormDataDispatch] = useReducer(formReducer, defaultForm());
  const setFormData = (value) => {
    if (typeof value === "function") {
      setFormDataDispatch(value);
      return;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      setFormDataDispatch({ type: "merge", payload: value });
      return;
    }
    setFormDataDispatch({ type: "replace", payload: value });
  };
  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [list, setList] = useState([]);
  const [reportData, setReportData] = useState([]);
  const [reportFilterOptions, setReportFilterOptions] = useState({ account_ids: [], warehouse_ids: [], farmer_ids: [], buyer_ids: [] });
  const [profitLossFilterOptions, setProfitLossFilterOptions] = useState({ buyers: [], consignees: [], farmers: [], dates: [] });
  const [profitLossOverheads, setProfitLossOverheads] = useState({ expenses: [], rents: [], adjustments: [] });
  const [profitLossDetails, setProfitLossDetails] = useState(null);
  const profitLossReturnRef = useRef(false);
  const [showProfitLossManualModal, setShowProfitLossManualModal] = useState(false);
  const [profitLossManualSaving, setProfitLossManualSaving] = useState(false);
  const [profitLossManualEditingId, setProfitLossManualEditingId] = useState("");
  const [profitLossManualForm, setProfitLossManualForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    warehouse_id: "",
    entry_type: "expense",
    amount: "",
    description: "",
  });
  const [showProfitLossRentModal, setShowProfitLossRentModal] = useState(false);
  const [profitLossRentEditingId, setProfitLossRentEditingId] = useState("");
  const [profitLossRentForm, setProfitLossRentForm] = useState({ rent_month: "", booking_date: "", monthly_rent: "", remarks: "" });
  const [warehouseStockReport, setWarehouseStockReport] = useState([]);
  const [reportPageInfo, setReportPageInfo] = useState({ page: 1, pageSize: PAGE_SIZE, hasMore: false });
  const [availableSaleStock, setAvailableSaleStock] = useState(null);
  const [reportUiState, reportUiDispatch] = useReducer(reportUiReducer, reportUiInitialState);
  const {
    reportPage,
    reportFilters,
    saleFollowupFilter,
    selectedLedgerBillId,
    selectedSaleLedgerBillId,
    showPurchaseBillWise,
    showSaleBillWise,
  } = reportUiState;
  const profitLossMode = reportFilters.profit_loss_mode || "direct";
  const setReportPage = (value) => reportUiDispatch({ type: "set_report_page", value: typeof value === "function" ? value(reportUiState.reportPage) : value });
  const setReportFilters = (value) => reportUiDispatch({ type: "set_report_filters", value: typeof value === "function" ? value(reportUiState.reportFilters) : value });
  const setSaleFollowupFilter = (value) => reportUiDispatch({ type: "set_sale_followup_filter", value: typeof value === "function" ? value(reportUiState.saleFollowupFilter) : value });
  const setSelectedLedgerBillId = (value) => reportUiDispatch({ type: "set_selected_ledger_bill_id", value });
  const updateReportFilter = (field, value) => {
    setReportFilters((prev) => {
      if (field === "company_account_id") {
        return {
          ...prev,
          company_account_id: value,
          warehouse_id: "",
          farmer_id: "",
        };
      }
      if (field === "warehouse_id") {
        return {
          ...prev,
          warehouse_id: value,
          farmer_id: "",
        };
      }
      return { ...prev, [field]: value };
    });
  };
  const setSelectedSaleLedgerBillId = (value) => reportUiDispatch({ type: "set_selected_sale_ledger_bill_id", value });
  const setShowPurchaseBillWise = (value) => reportUiDispatch({ type: "set_show_purchase_bill_wise", value });
  const setShowSaleBillWise = (value) => reportUiDispatch({ type: "set_show_sale_bill_wise", value });
  const [partyOutstanding, setPartyOutstanding] = useState(null);
  const [showPaymentAdjustPopup, setShowPaymentAdjustPopup] = useState(false);
  const [paymentAdjustments, setPaymentAdjustments] = useState([]);
  const [selectedPaymentId, setSelectedPaymentId] = useState(null);
  const [paymentBillSearch, setPaymentBillSearch] = useState("");
  const [selectedPaymentBillId, setSelectedPaymentBillId] = useState("");
  const [showReceiptAdjustPopup, setShowReceiptAdjustPopup] = useState(false);
  const [saleFollowupPaymentMenuId, setSaleFollowupPaymentMenuId] = useState("");
  const [saleFollowupBuyerPdfLoading, setSaleFollowupBuyerPdfLoading] = useState(false);
  const [receiptAdjustments, setReceiptAdjustments] = useState([]);
  const [selectedReceiptId, setSelectedReceiptId] = useState(null);
  const [stockDrilldown, setStockDrilldown] = useState(null);
  const [stockDrilldownFromDate, setStockDrilldownFromDate] = useState("");
  const [stockDrilldownToDate, setStockDrilldownToDate] = useState("");
  const [importingSale, setImportingSale] = useState(false);
  const [saleImportReview, setSaleImportReview] = useState(null);
  const [finalizingSaleImport, setFinalizingSaleImport] = useState(false);
  const [importingPurchase, setImportingPurchase] = useState(false);
  const [importingPayment, setImportingPayment] = useState(false);
  const [importingReceipt, setImportingReceipt] = useState(false);
  const [voucherNumberLoading, setVoucherNumberLoading] = useState(false);
  const [showSaleDeductionModal, setShowSaleDeductionModal] = useState(false);
  const [showWarehouseLoadingModal, setShowWarehouseLoadingModal] = useState(false);
  const [warehouseLoadingForm, setWarehouseLoadingForm] = useState({ date: new Date().toISOString().slice(0, 10), warehouse_id: "", product_id: "", lorry_no: "", loading_qty: "", description: "" });
  const [warehouseLoadingBillSearch, setWarehouseLoadingBillSearch] = useState("");
  const [warehouseLoadingBills, setWarehouseLoadingBills] = useState([]);
  const [warehouseLoadingAllocations, setWarehouseLoadingAllocations] = useState([]);
  const [warehouseLoadingSaving, setWarehouseLoadingSaving] = useState(false);
  const [saleBillSearch, setSaleBillSearch] = useState("");
  const [salePassBillRows, setSalePassBillRows] = useState([]);
  const [salePassBillsLoading, setSalePassBillsLoading] = useState(false);
  const salePassBillLoadTokenRef = useRef(0);
  const [journeyTemplateId, setJourneyTemplateId] = useState("");
  const [showSaleAdjustedModal, setShowSaleAdjustedModal] = useState(false);
  const [showSalePurchaseTagModal, setShowSalePurchaseTagModal] = useState(false);
  const [showTaggedSalePurchases, setShowTaggedSalePurchases] = useState(false);
  const [salePurchaseTagSearch, setSalePurchaseTagSearch] = useState("");
  const [salePurchaseRows, setSalePurchaseRows] = useState([]);
  const [salePurchaseLinks, setSalePurchaseLinks] = useState([]);
  const [saleTagTargetId, setSaleTagTargetId] = useState("");
  const [saleTagTargetRow, setSaleTagTargetRow] = useState(null);
  const [showPurchasePreview, setShowPurchasePreview] = useState(false);
  const [purchasePreviewRow, setPurchasePreviewRow] = useState(null);
  const [purchasePreviewLoading, setPurchasePreviewLoading] = useState(false);
  const [purchasePreviewOpenedFromLedger, setPurchasePreviewOpenedFromLedger] = useState(false);
  const purchasePreviewCacheRef = useRef(new Map());
  const purchasePreviewInFlightRef = useRef(new Map());
  const [purchaseBaseline, setPurchaseBaseline] = useState(null);
  const [showSalePreview, setShowSalePreview] = useState(false);
  const [salePreviewRow, setSalePreviewRow] = useState(null);
  const [salePreviewSummary, setSalePreviewSummary] = useState(null);
  const [salePreviewLoading, setSalePreviewLoading] = useState(false);
  const [selectedSaleReportRow, setSelectedSaleReportRow] = useState(null);
  const [saleTransportMode, setSaleTransportMode] = useState("auto");
  const [saleTransportManualAmount, setSaleTransportManualAmount] = useState("0.00");
  const [showMobileVoucherHeader, setShowMobileVoucherHeader] = useState(true);
  const [showMobileReportHeader, setShowMobileReportHeader] = useState(true);
  const [showMobileTradingTabs, setShowMobileTradingTabs] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [voucherPage, setVoucherPage] = useState(1);
  const [voucherSortAsc, setVoucherSortAsc] = useState(false);
  const [voucherPageInfo, setVoucherPageInfo] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1, hasMore: false });
  const masterLoadTokenRef = useRef(0);
  const masterDataLoadedRef = useRef(false);
  const masterLoadPromiseRef = useRef(null);
  const reportFilterCacheRef = useRef(new Map());
  const reportFilterInFlightRef = useRef(new Map());
  const reportDataCacheRef = useRef(new Map());
  const reportDataInFlightRef = useRef(new Map());
  const outstandingCacheRef = useRef(new Map());
  const outstandingInFlightRef = useRef(new Map());
  const paymentFarmersCacheRef = useRef(new Map());
  const paymentFarmersInFlightRef = useRef(new Map());
  const receiptBuyersCacheRef = useRef(new Map());
  const receiptBuyersInFlightRef = useRef(new Map());
  const arrowNavRootRef = useRef(null);
  const voucherPanelRef = useRef(null);
  const reportPanelRef = useRef(null);
  const voucherLoadTokenRef = useRef(0);
  const voucherInFlightRef = useRef(new Map());
  const reportLoadTokenRef = useRef(0);
  const warehouseById = useMemo(() => buildLookupMap(warehouses), [warehouses]);
  const farmerById = useMemo(() => buildLookupMap(farmers), [farmers]);
  const buyerById = useMemo(() => buildLookupMap(buyerNames), [buyerNames]);
  const companyById = useMemo(() => buildLookupMap(companies), [companies]);
  const companyAccountById = useMemo(() => buildLookupMap(companyAccounts), [companyAccounts]);
  const consigneeById = useMemo(() => buildLookupMap(consignees), [consignees]);
  const productById = useMemo(() => buildLookupMap(products), [products]);
  const employeeById = useMemo(() => buildLookupMap(employees), [employees]);
  const locationById = useMemo(() => buildLookupMap(locations), [locations]);
  const voucherById = useMemo(() => buildLookupMap(list), [list]);
  const selectedVoucher = voucherById.get(String(selectedPaymentId)) || null;
  const selectedReceiptVoucher = voucherById.get(String(selectedReceiptId)) || null;
  const selectedWarehouse = warehouseById.get(String(formData.warehouse_id)) || null;
  const selectedManualLocation = locationById.get(String(formData.location_id)) || null;
  const selectedWarehouseLocation = useMemo(() => {
    const locationId = String(getRecordId(selectedWarehouse?.location_id));
    return locationById.get(locationId)?.name || selectedManualLocation?.name || selectedWarehouse?.location || selectedWarehouse?.address || "";
  }, [locationById, selectedManualLocation, selectedWarehouse]);
  const selectedEmployee = employeeById.get(String(formData.employee_id)) || null;
  const selectedFarmer = farmerById.get(String(formData.farmer_id)) || null;
  const selectedBuyer = buyerById.get(String(formData.buyer_id || formData.company_id)) || null;
  const selectedBuyerCompany = companyById.get(String(formData.company_id || formData.buyer_id)) || null;
  const selectedConsignee = consigneeById.get(String(formData.consignee_id)) || null;
  const selectedProduct = productById.get(String(formData.product_id)) || null;
  const selectedEmployeeMobile = selectedEmployee?.mobile || selectedEmployee?.phone || selectedEmployee?.mobile_no || "";
  const selectedFarmerMobile = selectedFarmer?.mobile || selectedFarmer?.phone || selectedFarmer?.mobile_no || "";
  const selectedFarmerGst = selectedFarmer?.gst_no || selectedFarmer?.gst || "";
  const selectedFarmerPan = selectedFarmer?.pan_no || selectedFarmer?.pan || "";
  const selectedFarmerState = selectedFarmer?.state || "";
  const selectedWarehouseState = selectedWarehouse?.state || "";
  const purchasePartyState = selectedConsignee?.state || selectedFarmerState || "";
  const salePartyState = selectedBuyer?.state || selectedBuyerCompany?.state || selectedConsignee?.state || "";
  const selectedLocationName = selectedWarehouseLocation || selectedManualLocation?.name || "";
  const getProductName = (item) =>
    item?.product_name ||
    productById.get(String(item?.product_id))?.name ||
    item?.product ||
    "-";
  const getWarehouseName = (item) =>
    item?.warehouse_name ||
    warehouseById.get(String(item?.warehouse_id))?.name ||
    "-";
  const paymentWarehouseOptions = useMemo(() => {
    const byId = new Map();
    [...paymentWarehouses, ...warehouses].forEach((warehouse) => {
      const id = String(warehouse?.id || warehouse?._id || "").trim();
      if (id && !byId.has(id)) byId.set(id, warehouse);
    });
    const selectedId = String(formData.warehouse_id || "").trim();
    if (selectedId && !byId.has(selectedId)) {
      byId.set(selectedId, {
        id: selectedId,
        name: formData.warehouse_name || "Selected warehouse",
      });
    }
    return Array.from(byId.values());
  }, [formData.warehouse_id, formData.warehouse_name, paymentWarehouses, warehouses]);
  const getFarmerName = (item) =>
    item?.farmer_name ||
    farmerById.get(String(item?.farmer_id))?.name ||
    "-";
  const getBuyerId = (item) => item?.buyer_id || item?.company_id || "";
  const getBuyerName = (item) => {
    const buyerId = String(getBuyerId(item) || "");
    const buyer = buyerById.get(buyerId) || {};
    const company = companyById.get(String(item?.company_id || buyerId)) || {};
    const candidates = [
      item?.buyer_name,
      item?.party_name,
      item?.company_name,
      buyer?.name,
      buyer?.buyer_name,
      buyer?.company_name,
      buyer?.party_name,
      company?.name,
      company?.company_name,
    ];
    const found = candidates.find((value) => {
      const text = String(value ?? "").trim();
      return text && text !== "-" && text.toLowerCase() !== "unknown party";
    });
    return found || "-";
  };
  const saleQtyFromData = (data) => {
    const newWeight = Math.max(toNumber(data.gross_weight) - toNumber(data.tare_weight), 0);
    return newWeight || toNumber(data.quantity) || toNumber(data.unloading_qty);
  };
  const saleDispatchQtyFromData = (data) => {
    const newWeight = Math.max(toNumber(data.gross_weight) - toNumber(data.tare_weight), 0);
    return toNumber(data.dispatch_qty) || toNumber(data.quantity) || newWeight || toNumber(data.unloading_qty);
  };
  const saleGrossAmountFromData = (data) => saleDispatchQtyFromData(data) * toNumber(data.rate);
  const saleBillAmountFromData = (data) => toNumber(data.amount) || saleGrossAmountFromData(data);
  const filteredConsignees = useMemo(() => {
    const buyerId = String(formData.buyer_id || formData.company_id || "");
    if (!buyerId) return consignees;
    return consignees.filter((c) => consigneeHasBuyer(c, buyerId));
  }, [consignees, formData.buyer_id, formData.company_id]);
  const openStockDrilldown = async (item, mode) => {
    setStockDrilldownFromDate("");
    setStockDrilldownToDate("");
    const rowKey = [item.warehouse_id, item.company_account_id, item.product_id].map((value) => String(value || "")).join("::");
    setStockDrilldown({ item: { ...item, purchase_details: [], sale_details: [] }, mode, loading: true });
    try {
      const response = await API.get("/api/wh-vouchers/report/warehouse-stock", {
        params: {
          view: "details",
          warehouse_id: item.warehouse_id,
          company_account_id: item.company_account_id || "",
          product_id: item.product_id,
        },
      });
      setStockDrilldown((current) => {
        if (!current) return current;
        const currentKey = [current.item.warehouse_id, current.item.company_account_id, current.item.product_id]
          .map((value) => String(value || "")).join("::");
        return currentKey === rowKey
          ? { ...current, item: response.data || current.item, loading: false }
          : current;
      });
    } catch (error) {
      console.error("Failed to load warehouse stock details:", error);
      setStockDrilldown((current) => {
        if (!current) return current;
        const currentKey = [current.item.warehouse_id, current.item.company_account_id, current.item.product_id]
          .map((value) => String(value || "")).join("::");
        return currentKey === rowKey ? { ...current, loading: false } : current;
      });
    }
  };
  const openSaleJourneyReport = () => {
    setReportFilters((prev) => ({
      ...prev,
      sale_journey_token: formData.journey_token || selectedSalePassBill?.journey_token || "",
      sale_lorry_no: selectedSalePassBill?.lorry_no || formData.lorry_no || "",
      sale_bill_no: selectedSalePassBill?.voucher_no || selectedSalePassBill?.bill_no || formData.bill_no || "",
    }));
    setActiveTab("reports");
    setActiveReport("sale-journey");
  };
  const applyAddQty = (extraQty) => {
    setFormData((prev) => ({
      ...prev,
      add_qty: formatDecimal4(Math.max(toNumber(extraQty), 0)),
    }));
  };
  const getJourneySourceLabel = (row) => {
    const parts = [
      row.warehouse_name || getWarehouseName(row),
      row.location_name || "",
      row.journey_note || row.description || row.reference_id || "",
    ].map((value) => String(value || "").trim()).filter(Boolean);
    return parts.join(" | ") || "-";
  };
  const purchaseDeductionTotal = purchaseDeductionFields.reduce((sum, field) => sum + toNumber(formData[field.key]), 0);
  const purchaseNewWeight = toNumber(formData.gross_weight) - toNumber(formData.tare_weight);
  const safePurchaseNewWeight = Math.max(purchaseNewWeight, 0);
  const purchaseNetWeight =
    safePurchaseNewWeight -
    toNumber(formData.dhalta) -
    purchaseDeductionTotal;
  const safePurchaseNetWeight = Math.max(purchaseNetWeight, 0);
  const purchaseGrossAmount = safePurchaseNetWeight * toNumber(formData.rate);
  const purchaseClaimAmount = toNumber(formData.claim_amount) || toNumber(formData.bags_claim);
  const purchaseTotalDeduction =
    purchaseClaimAmount +
    toNumber(formData.labour) +
    toNumber(formData.transport_charge) +
    toNumber(formData.cd_amount) +
    toNumber(formData.tds_amount) +
    toNumber(formData.other_deduction) +
    toNumber(formData.adjustment_amount);
  const purchaseRoundOff = toNumber(formData.round_off);
  const purchaseGstDetails = calculateGst(
    purchaseGrossAmount,
    selectedProduct?.gst_percent ?? formData.gst_percent,
    selectedWarehouseState,
    purchasePartyState
  );
  const purchaseGrandTotal = purchaseGstDetails.grandTotal;
  const purchaseNetPayable = Math.max(purchaseGrandTotal - purchaseTotalDeduction + purchaseRoundOff, 0);
  const saleGstDetails = calculateGst(
    saleGrossAmountFromData(formData),
    selectedProduct?.gst_percent ?? formData.gst_percent,
    selectedWarehouseState,
    salePartyState
  );
  const saleGrandTotal = saleGstDetails.grandTotal;
  const purchaseDeductionDefaults = purchaseBaseline || {
    less_bags_weight: "",
    moisture: "",
    dunki: "",
    fungus: "",
    discolour: "",
    others: "",
    bags_claim: "",
    labour: "",
    transport_charge: "",
    round_off: "",
  };
  const purchaseAutoFillDefaults = {
    ...purchaseDeductionDefaults,
    bags_claim: purchaseDeductionDefaults.bags_claim || "",
    labour: purchaseDeductionDefaults.labour || "",
    transport_charge: purchaseDeductionDefaults.transport_charge || "",
    round_off: purchaseDeductionDefaults.round_off || "",
  };
  const paymentAdjustmentTotal = paymentAdjustments.reduce(
    (sum, item) => sum + toNumber(item.adjusted_amount),
    0
  );
  const paymentFinancialStats = partyOutstanding?.stats || {};
  const paymentTotalBill = toNumber(
    paymentFinancialStats.total_bill ??
    paymentFinancialStats.total_purchase ??
    paymentFinancialStats.bill_amount
  );
  const paymentTotalDeduction = toNumber(
    paymentFinancialStats.total_deduction ??
    paymentFinancialStats.deduction_total
  );
  const paymentTotalPaid = toNumber(
    paymentFinancialStats.total_payment ??
    paymentFinancialStats.paid ??
    paymentFinancialStats.payment_total
  );
  // Keep the existing outstanding calculation as the accounting source of truth.
  // The deduction card is informational and is not subtracted twice from an already-net payable amount.
  const paymentTotalDue = toNumber(
    paymentFinancialStats.outstanding ??
    (paymentTotalBill - paymentTotalPaid)
  );
  const receiptAdjustmentTotal = receiptAdjustments.reduce(
    (sum, item) => sum + toNumber(item.adjusted_amount),
    0
  );
  const voucherPermissionMap = {
    purchase: "warehouse.trading.purchase.view",
    sale: "warehouse.trading.sale.view",
    payment: "warehouse.trading.payment.view",
    receipt: "warehouse.trading.receipt.view",
    journal: "warehouse.trading.journal.view",
  };
  const reportPermissionMap = {
    sale: "warehouse.trading.report.sale",
    purchase: "warehouse.trading.report.purchase",
    payment: "warehouse.trading.payment.view",
    "purchase-party-ledger": "warehouse.trading.report.purchase",
    "sale-party-ledger": "warehouse.trading.report.sale",
    "sale-followup": "warehouse.trading.report.sale",
    "sale-journey": "warehouse.trading.report.sale",
    "warehouse-stock": "warehouse.trading.report.purchase",
    "fifo-stock": "warehouse.trading.report.purchase",
    "profit-loss": "warehouse.trading.report.profitLoss",
  };
  const reportEndpointMap = {
    sale: "sale-summary",
    purchase: "purchase-summary",
    payment: "payment",
    "purchase-party-ledger": "purchase-party-ledger",
    "sale-party-ledger": "sale-party-ledger",
    "sale-followup": "sale-followup",
    "sale-journey": "sale-journey",
    "warehouse-stock": "warehouse-stock",
    "fifo-stock": "fifo-stock",
    "profit-loss": "profit-loss",
  };
  const reportLabels = {
    sale: "Sale Summary",
    purchase: "Purchase Detail",
    payment: "Payment Report",
    "purchase-party-ledger": "Purchase Party Ledger",
    "sale-party-ledger": "Sale Party Ledger",
    "sale-followup": "Sale Follow-up",
    "sale-journey": "Sale Journey Report",
    "warehouse-stock": "Warehouse Stock",
    "fifo-stock": "FIFO Stock",
    "profit-loss": "Profit/Loss",
  };
  const canUseTrading = hasPermission(user, "warehouse.trading.view");
  const canUsePurchase = hasPermission(user, "warehouse.trading.purchase.view") || hasPermission(user, "warehouse.trading.purchase.create") || hasPermission(user, "warehouse.trading.purchase.edit") || hasPermission(user, "warehouse.trading.purchase.delete");
  const canUseSale = hasPermission(user, "warehouse.trading.sale.view") || hasPermission(user, "warehouse.trading.sale.create") || hasPermission(user, "warehouse.trading.sale.edit") || hasPermission(user, "warehouse.trading.sale.delete");
  const canCreateWarehouseLoading = hasPermission(user, "warehouse.trading.sale.create") || hasPermission(user, "warehouse.trading.sale.edit");
  const canUsePayment = hasPermission(user, "warehouse.trading.payment.view") || hasPermission(user, "warehouse.trading.payment.create") || hasPermission(user, "warehouse.trading.payment.edit") || hasPermission(user, "warehouse.trading.payment.delete");
  const canUseReceipt = hasPermission(user, "warehouse.trading.receipt.view") || hasPermission(user, "warehouse.trading.receipt.create") || hasPermission(user, "warehouse.trading.receipt.edit") || hasPermission(user, "warehouse.trading.receipt.delete");
  const canUseJournal = hasPermission(user, "warehouse.trading.journal.view") || hasPermission(user, "warehouse.trading.journal.create") || hasPermission(user, "warehouse.trading.journal.edit") || hasPermission(user, "warehouse.trading.journal.delete");
  const canUseWarehouseStockReport = hasPermission(user, "warehouse.trading.report.purchase") || hasPermission(user, "warehouse.trading.report.sale");
  const allowedVoucherTypes = Object.keys(voucherPermissionMap).filter((type) => {
    if (type === "purchase") return canUsePurchase;
    if (type === "sale") return canUseSale;
    if (type === "payment") return canUsePayment;
    if (type === "receipt") return canUseReceipt;
    if (type === "journal") return canUseJournal;
    return false;
  });
  const allowedReports = Object.keys(reportPermissionMap).filter((type) => {
    if (type === "sale" || type === "sale-party-ledger" || type === "sale-followup" || type === "sale-journey") {
      // Sale reports must remain visible for users who can access the Sale module.
      // Some older roles only have the Sale view permission and do not have the
      // newer report-specific permission yet.
      return hasPermission(user, "warehouse.trading.report.sale") || canUseSale;
    }
    if (type === "warehouse-stock") {
      return canUseWarehouseStockReport;
    }
    if (type === "purchase" || type === "purchase-party-ledger" || type === "fifo-stock") {
      return hasPermission(user, "warehouse.trading.report.purchase");
    }
    if (type === "payment") {
      return canUsePayment;
    }
    if (type === "profit-loss") {
      return hasPermission(user, "warehouse.trading.report.profitLoss");
    }
    return false;
  });
  const saleDispatchQty = toNumber(formData.dispatch_qty) || toNumber(formData.quantity) || toNumber(formData.unloading_qty);
  const saleUnloadingQty = toNumber(formData.unloading_qty);
  const saleRejectQty = toNumber(formData.reject_qty);
  const saleRemainingQty = Math.max(saleDispatchQty - saleUnloadingQty, 0);
  const saleShortageQty = saleRemainingQty;
  const saleShortageAmount = saleShortageQty * toNumber(formData.rate);
  const saleAddQty = Math.max(toNumber(formData.add_qty), 0);
  const saleNextBillQty = Math.max(saleRemainingQty + saleAddQty, 0);
  const saleTotalQtyPreview = saleNextBillQty;
  const saleQualityDeduction =
    toNumber(formData.moisture) +
    toNumber(formData.dunki) +
    toNumber(formData.fungus) +
    toNumber(formData.discolour) +
    toNumber(formData.others);
  const saleTransportCharge = toNumber(formData.transport_charge);
  const saleCashDiscountAmount = Number((saleBillAmountFromData(formData) * toNumber(formData.cd_percent) / 100).toFixed(2));
  const partySaleTotal = list
    .filter((item) => {
      const sameBuyer = String(getBuyerId(item) || "") === String(formData.buyer_id || formData.company_id || "");
      const sameAccount = String(item.company_account_id || "") === String(formData.company_account_id || "");
      return sameBuyer && (!formData.company_account_id || sameAccount);
    })
    .reduce((sum, item) => sum + toNumber(item.total_amount || item.net_receivable_amount || item.net_amount || item.amount), 0);
  const tdsEligible = partySaleTotal > 5000000;
  const autoTdsAmount = tdsEligible
    ? Math.max(saleBillAmountFromData(formData) - saleShortageAmount - saleQualityDeduction - saleTransportCharge - saleCashDiscountAmount - toNumber(formData.adjustment_amount), 0) * 0.001
    : 0;
  const selectedBuyerSaleRows = list.filter((item) => {
    const sameBuyer = String(getBuyerId(item) || "") === String(formData.buyer_id || formData.company_id || "");
    const sameAccount = !formData.company_account_id || String(item.company_account_id || "") === String(formData.company_account_id || "");
    return activeVoucherType === "sale" && sameBuyer && sameAccount;
  });
  const selectedBuyerSaleQty = selectedBuyerSaleRows.reduce((sum, item) => sum + toNumber(item.quantity || item.total_quantity || item.unloading_qty), 0);
  const selectedBuyerSaleAmount = selectedBuyerSaleRows.reduce((sum, item) => sum + toNumber(item.net_receivable_amount || item.net_amount || item.amount), 0);
  const selectedBuyerPendingAmount = (partyOutstanding?.sales || []).reduce((sum, item) => sum + toNumber(item.pending_amount), 0);
  const selectedBuyerBalanceAmount = toNumber(partyOutstanding?.stats?.outstanding ?? partyOutstanding?.outstanding ?? selectedBuyerPendingAmount);
  const selectedWarehouseStockRow = warehouseStockReport.find((item) =>
    String(item.warehouse_id || "") === String(formData.warehouse_id || "") &&
    String(item.product_id || "") === String(formData.product_id || "")
  );
  const selectedWarehouseBalanceQty = availableSaleStock !== null
    ? toNumber(availableSaleStock)
    : selectedWarehouseStockRow
      ? toNumber(selectedWarehouseStockRow.stock_qty)
      : null;
  const againstPurchaseRows = salePurchaseRows
    .filter((item) => {
      if (formData.against_purchase_farmer_id && String(item.farmer_id || "") !== String(formData.against_purchase_farmer_id)) return false;
      if (formData.company_account_id && String(item.company_account_id || "") !== String(formData.company_account_id)) return false;
      if (formData.product_id && String(item.product_id || "") !== String(formData.product_id)) return false;
      if (formData.warehouse_id && String(item.warehouse_id || "") !== String(formData.warehouse_id)) return false;
      if (formData.consignee_id && item.consignee_id && String(item.consignee_id) !== String(formData.consignee_id)) return false;
      return true;
    })
    .slice()
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  const againstPurchaseLinkMap = new Map(salePurchaseLinks.map((item) => [String(item.purchase_id), item]));
  const linkedPurchaseQty = salePurchaseLinks.reduce((sum, item) => sum + toNumber(item.quantity || item.weight), 0);
  const linkedPurchaseAmount = salePurchaseLinks.reduce((sum, item) => sum + toNumber(item.amount || (toNumber(item.quantity || item.weight) * toNumber(item.rate))), 0);
  const directPurchaseQty = formData.sale_type === "direct" ? saleQtyFromData(formData) : 0;
  const directPurchaseAmount = directPurchaseQty * toNumber(formData.direct_purchase_rate);
  const againstPurchaseTotalQty = formData.sale_type === "direct" ? directPurchaseQty : linkedPurchaseQty;
  const againstPurchaseTotalAmount = formData.sale_type === "direct" ? directPurchaseAmount : linkedPurchaseAmount;
  const purchaseTaggedDeductionDetails = salePurchaseLinks.map((item) => {
    const qty = toNumber(item.quantity || item.weight);
    const fullQty = toNumber(item.purchase_total_qty || item.total_qty || item.purchase_quantity || qty);
    const ratio = fullQty > 0 ? Math.min(qty / fullQty, 1) : 1;
    const getAuto = (key, altKey = null) => toNumber(item[key] ?? (altKey ? item[altKey] : 0)) * ratio;
    const claim = getAuto("claim_amount", "bags_claim");
    const shortage = getAuto("shortage_amount", "shortage_qty");
    const freight = getAuto("transport_charge");
    const others = getAuto("other_deduction", "others");
    const labour = getAuto("labour");
    const moisture = getAuto("moisture");
    const dunki = getAuto("dunki");
    const fungus = getAuto("fungus");
    const discolour = getAuto("discolour");
    const lessBags = getAuto("less_bags_weight");
    const cd = getAuto("cd_amount");
    const adjustment = getAuto("adjustment_amount");
    const tds = getAuto("tds_amount");
    const roundOff = getAuto("round_off");
    const total = toNumber(item.total_deduction ?? item.total_deduct_amount ?? (claim + shortage + freight + others + labour + moisture + dunki + fungus + discolour + lessBags + cd + adjustment + tds));
    return { item, claim, shortage, freight, others, labour, moisture, dunki, fungus, discolour, lessBags, cd, adjustment, tds, roundOff, total };
  });
  const purchaseTaggedDeductionTotal = purchaseTaggedDeductionDetails.reduce((sum, d) => sum + d.total, 0);
  const netPurchaseSummaryValue = Math.max(againstPurchaseTotalAmount - purchaseTaggedDeductionTotal, 0);
  const saleAutoClaimAmount = saleShortageAmount;
  const saleAutoOtherDeduction = saleQualityDeduction;
  const saleEffectiveClaimAmount = String(formData.claim_amount ?? "").trim() === "" ? 0 : toNumber(formData.claim_amount);
  const saleAdditionalAmount = toNumber(formData.additional_amount);
  const saleEffectiveOtherDeduction = String(formData.other_deduction ?? "").trim() === "" ? saleAutoOtherDeduction : toNumber(formData.other_deduction);
  const saleEffectiveTdsAmount = toNumber(formData.tds_amount);
  const saleDeductionTotal = saleShortageAmount + saleEffectiveClaimAmount + saleEffectiveOtherDeduction + saleTransportCharge + saleCashDiscountAmount + toNumber(formData.adjustment_amount) + saleEffectiveTdsAmount;
  const saleNetReceivablePreview =
    saleGrandTotal -
    saleDeductionTotal +
    saleAdditionalAmount +
    toNumber(formData.round_off);
  const saleProfitLossPreview = saleNetReceivablePreview - netPurchaseSummaryValue;

  const resetSaleDeductionsToAuto = () => {
    setFormData((prev) => ({
      ...prev,
      claim_amount: "",
      other_deduction: saleAutoOtherDeduction ? saleAutoOtherDeduction.toFixed(2) : "",
      tds_amount: "",
    }));
  };

  const updateSalePurchaseLink = (purchase, quantityValue) => {
    const purchaseId = String(purchase.id || purchase._id || "");
    const quantity = Math.max(0, toNumber(quantityValue));
    const rate = toNumber(purchase.rate);
    const tag = buildSalePurchaseTag(purchase, purchase.farmer_id || formData.against_purchase_farmer_id || formData.farmer_id || "");
    setSalePurchaseLinks((prev) => {
      const others = prev.filter((item) => String(item.purchase_id) !== purchaseId);
      if (!purchaseId || quantity <= 0) return others;
      return [
        ...others,
        {
          ...tag,
          purchase_id: purchaseId,
          voucher_no: purchase.voucher_no || tag.voucher_no || "",
          farmer_id: String(purchase.farmer_id || formData.against_purchase_farmer_id || formData.farmer_id || ""),
          quantity,
          rate,
          amount: Number((quantity * rate).toFixed(2)),
          weight: quantity,
          source: "manual",
        },
      ];
    });
  };

  const tagDirectSalePurchase = async (purchase) => {
    const target = saleTagTargetRow || formData || {};
    const tag = buildSalePurchaseTag(purchase, target.farmer_id || target.against_purchase_farmer_id || "");
    if (!tag.purchase_id) return;

    const nextTag = {
      ...tag,
      purchase_id: tag.purchase_id,
      voucher_no: tag.voucher_no,
      farmer_id: String(tag.farmer_id || target.farmer_id || target.against_purchase_farmer_id || ""),
      quantity: tag.weight,
      weight: tag.weight,
      rate: tag.rate,
      amount: Number((tag.weight * tag.rate).toFixed(2)),
      source: "manual",
    };
    const nextLinks = [...salePurchaseLinks.filter((item) => String(item.purchase_id) !== tag.purchase_id), nextTag];
    setSalePurchaseLinks(nextLinks);

    if (saleTagTargetId) {
      try {
        await API.put(`/api/wh-vouchers/sale/${saleTagTargetId}`, {
          deduction_only: true,
          against_purchase_enabled: true,
          against_purchase_links: nextLinks,
        });
        if (showSalePreview && saleTagTargetId) {
          try {
            const refreshed = await API.get(`/api/wh-vouchers/sale/${saleTagTargetId}/summary`);
            setSalePreviewSummary(refreshed.data || null);
            if (refreshed.data?.sale) setSalePreviewRow(refreshed.data.sale);
          } catch {
            // Keep the just-tagged local list when preview refresh is unavailable.
          }
        }
        toast.success("Purchase bill tagged to sale", { theme: "colored", autoClose: 1800 });
      } catch (err) {
        toast.error(err?.response?.data?.error || "Purchase tag save failed", { theme: "colored", autoClose: 3000 });
      }
    }
  };

  const untagDirectSalePurchase = async (purchaseId) => {
    const nextLinks = salePurchaseLinks.filter((item) => String(item.purchase_id) !== String(purchaseId));
    setSalePurchaseLinks(nextLinks);
    if (saleTagTargetId) {
      try {
        await API.put(`/api/wh-vouchers/sale/${saleTagTargetId}`, {
          deduction_only: true,
          against_purchase_enabled: nextLinks.length > 0,
          against_purchase_links: nextLinks,
        });
        toast.success("Purchase bill untagged", { theme: "colored", autoClose: 1800 });
      } catch (err) {
        toast.error(err?.response?.data?.error || "Purchase untag save failed", { theme: "colored", autoClose: 3000 });
      }
    }
  };

  const openSalePurchaseTagging = async (targetSale = null) => {
    const target = targetSale || formData || {};
    const saleId = String(target?.id || target?._id || editId || "").trim();
    setSaleTagTargetId(saleId);
    setSaleTagTargetRow(target);
    if (Array.isArray(target?.against_purchase_links)) {
      setSalePurchaseLinks(target.against_purchase_links);
    } else if (saleId) {
      try {
        const summary = await API.get(`/api/wh-vouchers/sale/${saleId}/summary`);
        setSalePurchaseLinks(Array.isArray(summary.data?.purchase_links) ? summary.data.purchase_links : []);
      } catch {
        setSalePurchaseLinks([]);
      }
    }
    setShowTaggedSalePurchases(false);
    setSalePurchaseTagSearch("");
    await loadSalePurchaseRows(target);
    setShowSalePurchaseTagModal(true);
  };

  const directSaleAvailablePurchaseRows = useMemo(
    () => filterAvailablePurchaseTags(salePurchaseRows, salePurchaseLinks),
    [salePurchaseRows, salePurchaseLinks]
  );
  const filteredSalePurchaseTagRows = useMemo(() => {
    const query = salePurchaseTagSearch.trim().toLowerCase();
    const rows = showTaggedSalePurchases ? salePurchaseLinks : directSaleAvailablePurchaseRows;
    if (!query) return rows;
    return rows.filter((purchase) => {
      const tag = buildSalePurchaseTag(purchase, formData.farmer_id || formData.against_purchase_farmer_id || "");
      return [
        purchase.voucher_no,
        tag.voucher_no,
        purchase.farmer_name,
        tag.farmer_name,
        purchase.lorry_no,
        tag.lorry_no,
        purchase.consignee_name,
        tag.consignee_name,
      ].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [directSaleAvailablePurchaseRows, formData.against_purchase_farmer_id, formData.farmer_id, salePurchaseLinks, salePurchaseTagSearch, showTaggedSalePurchases]);
  const saleVoucherPassBills = salePassBillRows.filter((item) => {
    const search = saleBillSearch.trim().toLowerCase();
    const searchable = [
      item.voucher_no,
      item.bill_no,
      item.lorry_no,
      item.reference_id,
      item.buyer_name,
      item.company_name,
      getBuyerName(item),
      item.consignee_name,
      getProductName(item),
    ].join(" ").toLowerCase();
    // Ensure we only show sale vouchers here. Prefer explicit `voucher_type` when available,
    // otherwise fall back to presence of buyer/company fields which indicate sale.
    const isSaleType = String(item.voucher_type || "").toLowerCase() === "sale" || Boolean(item.buyer_id || item.company_id);
    const dispatchQty = saleDispatchQtyFromData(item);
    const unloadingQty = toNumber(item.unloading_qty);
    return isSaleType && dispatchQty > unloadingQty + 0.0001 && (!search || searchable.includes(search));
  });
  const selectedSalePassBill =
    salePassBillRows.find((row) => String(row.id || row._id) === String(editId)) ||
    list.find((row) => String(row.id || row._id) === String(editId)) ||
    saleVoucherPassBills.find((row) => String(row.id || row._id) === String(editId)) ||
    null;
  const selectedSalePassJourneyKey = String(
    selectedSalePassBill?.journey_token ||
      selectedSalePassBill?.journey_id ||
      selectedSalePassBill?.journey_group_no ||
      formData.journey_token ||
      ""
  ).trim();
  const selectedSalePassJourneyRows = selectedSalePassJourneyKey
    ? list.filter((row) => String(row.journey_token || row.journey_id || row.journey_group_no || "") === selectedSalePassJourneyKey)
    : (selectedSalePassBill || formData.lorry_no)
      ? list.filter((row) => {
          const sameLorry = String(row.lorry_no || "") === String(selectedSalePassBill?.lorry_no || formData.lorry_no || "");
          const sameDate = selectedSalePassBill?.date ? String(row.date || "") === String(selectedSalePassBill.date || "") : true;
          return sameLorry && sameDate;
        })
      : [];
  const selectedSalePassJourneyRemainingQty = Math.max(
    saleDispatchQty - selectedSalePassJourneyRows.reduce((sum, row) => sum + toNumber(row.unloading_qty || row.quantity || row.total_quantity || 0), 0),
    0
  );

  useEffect(() => {
    if (activeTab !== "vouchers" || activeVoucherType !== "sale" || !showSaleDeductionModal) return;
    if (editId && selectedSalePassBill) return;
    const preferredLorry = String(formData.lorry_no || "").trim();
    const preferredToken = String(formData.journey_token || "").trim();
    const autoSelected =
      saleVoucherPassBills.find((row) => preferredToken && String(row.journey_token || row.journey_id || row.journey_group_no || "") === preferredToken) ||
      saleVoucherPassBills.find((row) => preferredLorry && String(row.lorry_no || "") === preferredLorry) ||
      saleVoucherPassBills[0] ||
      null;
    if (autoSelected && String(editId || "") !== String(autoSelected.id || autoSelected._id || "")) {
      selectSaleVoucherForPass(autoSelected.id || autoSelected._id);
    }
  }, [activeTab, activeVoucherType, showSaleDeductionModal, editId, selectedSalePassBill, saleVoucherPassBills, formData.lorry_no, formData.journey_token]);

  useEffect(() => {
    if (!showSaleDeductionModal || activeVoucherType !== "sale") return;
    const token = ++salePassBillLoadTokenRef.current;
    const timer = window.setTimeout(async () => {
      setSalePassBillsLoading(true);
      try {
        const response = await API.get("/api/wh-vouchers/sale", {
          params: {
            page: 1,
            limit: 100,
            order: "desc",
            pending_unloading: 1,
            search: String(saleBillSearch || "").trim() || undefined,
          },
        });
        if (token !== salePassBillLoadTokenRef.current) return;
        const payload = response.data || {};
        setSalePassBillRows(Array.isArray(payload) ? payload : (Array.isArray(payload.data) ? payload.data : []));
      } catch (error) {
        if (token !== salePassBillLoadTokenRef.current) return;
        console.error("Failed to search pending-unloading sale bills:", error);
        setSalePassBillRows([]);
      } finally {
        if (token === salePassBillLoadTokenRef.current) setSalePassBillsLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      salePassBillLoadTokenRef.current += 1;
    };
  }, [showSaleDeductionModal, activeVoucherType, saleBillSearch]);

  useEffect(() => {
    if (!showWarehouseLoadingModal) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await API.get("/api/wh-vouchers/sale", { params: {
          page: 1, limit: 100, order: "desc", search: String(warehouseLoadingBillSearch || "").trim() || undefined,
        } });
        if (!active) return;
        const payload = response.data || {};
        const rows = Array.isArray(payload) ? payload : (Array.isArray(payload.data) ? payload.data : []);
        setWarehouseLoadingBills(rows.filter((row) => !row.warehouse_loading_id));
      } catch (error) {
        if (active) setWarehouseLoadingBills([]);
        console.error("Failed to search Sale Bills for warehouse loading:", error);
      }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [showWarehouseLoadingModal, warehouseLoadingBillSearch]);

  const saleAdjustedBills = list.filter((item) => {
    const sameWarehouse = !formData.warehouse_id || String(item.warehouse_id || "") === String(formData.warehouse_id);
    const sameAccount = !formData.company_account_id || String(item.company_account_id || "") === String(formData.company_account_id);
    const hasAdjustment =
      toNumber(item.shortage_quantity) > 0 ||
      toNumber(item.claim_amount) > 0 ||
      toNumber(item.other_deduction) > 0 ||
      toNumber(item.cd_amount) > 0 ||
      toNumber(item.adjustment_amount) > 0 ||
      toNumber(item.tds_amount) > 0 ||
      Boolean(item.unloading_date);
    const search = saleBillSearch.trim().toLowerCase();
    const searchable = [
      item.voucher_no,
      item.lorry_no,
      item.reference_id,
      getBuyerName(item),
      item.consignee_name,
      getProductName(item),
    ].join(" ").toLowerCase();
    return sameWarehouse && sameAccount && hasAdjustment && (!search || searchable.includes(search));
  });

  // Load initial data
  useEffect(() => {
    const requestedType = searchParams.get("type");
    const requestedTab = searchParams.get("tab");
    const requestedReport = searchParams.get("report");
    const requestedMode = searchParams.get("mode");
    const requestedFromDate = searchParams.get("from_date");
    const requestedToDate = searchParams.get("to_date");
    const validVoucherTypes = allowedVoucherTypes;
    const validReports = allowedReports;
    const hasExplicitSection = Boolean(
      validVoucherTypes.includes(requestedType) ||
      requestedTab === "reports" ||
      validReports.includes(requestedReport)
    );
    const nextTab = validVoucherTypes.includes(requestedType)
      ? "vouchers"
      : requestedTab === "reports" || validReports.includes(requestedReport)
        ? "reports"
        : validVoucherTypes.length
          ? "vouchers"
          : validReports.length
            ? "reports"
            : "vouchers";
    const nextVoucherType = validVoucherTypes.includes(requestedType) ? requestedType : validVoucherTypes[0] || "purchase";
    const nextReport = validReports.includes(requestedReport) ? requestedReport : validReports[0] || "sale";

    setActiveTab(hasExplicitSection ? nextTab : null);
    setActiveVoucherType(nextVoucherType);
    setActiveReport(nextReport);

    // Bank Statement hand-off: prefill only the voucher header values.
    // Party selection and the existing Open Adjustment workflow remain manual.
    const bankTransactionId = searchParams.get("bank_transaction_id");
    const bankAmount = Number(searchParams.get("bank_amount") || 0);
    if (bankTransactionId && ["payment", "receipt"].includes(requestedType) && bankAmount > 0) {
      const bankDate = searchParams.get("bank_date") || new Date().toISOString().slice(0, 10);
      const bankName = searchParams.get("bank_name") || "Bank";
      const bankRef = searchParams.get("bank_ref") || bankTransactionId;
      const particulars = searchParams.get("bank_particulars") || "";
      setFormData((current) => ({
        ...current,
        date: bankDate,
        amount: String(bankAmount),
        payment_mode: requestedType === "payment" ? "on_account" : current.payment_mode,
        description: `Bank: ${bankName} | Ref: ${bankRef}${particulars ? ` | Particulars: ${particulars}` : ""}`,
        bank_transaction_id: bankTransactionId,
        bank_name: bankName,
        bank_reference: bankRef,
      }));
      setEditId(null);
      setPaymentAdjustments([]);
      setReceiptAdjustments([]);
    }
    if (nextReport === "profit-loss" && ["direct", "warehouse"].includes(requestedMode)) {
      setReportFilters((current) => ({
        ...current,
        profit_loss_mode: requestedMode,
        profit_from_date: requestedFromDate || "",
        profit_to_date: requestedToDate || "",
      }));
    }
    if (nextTab === "reports") {
      setShowMobileTradingTabs(true);
    }

    // Master data is loaded only by the dedicated Vouchers effect below.
    // This prevents the URL/search-param effect from starting a duplicate bundle.
  }, [searchParams]);

  // Load master data once when Vouchers is actually visible. Delay it slightly
  // so the first voucher table paint is not competing with nine master requests.
  useEffect(() => {
    if (activeTab !== "vouchers") return;
    masterDataLoadedRef.current = false;
    const timer = window.setTimeout(() => { loadData(); }, 900);
    return () => window.clearTimeout(timer);
  }, [activeTab, activeVoucherType]);

  // Profit/Loss filters need the full party master lists even when Reports is
  // opened while the selected voucher type would normally load fewer lists.
  useEffect(() => {
    if (activeTab !== "reports" || activeReport !== "profit-loss") return;
    loadData({ force: true });
  }, [activeTab, activeReport]);

  // Load voucher list when type changes
  useEffect(() => {
    if (activeTab !== "vouchers") return;
    const timer = window.setTimeout(() => {
      loadVouchers();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [activeTab, activeVoucherType, voucherSortAsc, voucherPage, globalSearch]);

  useEffect(() => {
    if (activeTab === "vouchers") {
      fetchNextVoucherNo(activeVoucherType);
      setPartyOutstanding(null);
      setPaymentAdjustments([]);
      setSelectedPaymentId(null);
      setShowPaymentAdjustPopup(false);
      setReceiptAdjustments([]);
      setSelectedReceiptId(null);
      setShowReceiptAdjustPopup(false);
      setSalePurchaseLinks([]);
      setFormData((prev) => ({ ...prev, reference_type: "", reference_id: "" }));
    }
  }, [activeTab, activeVoucherType]);

  useEffect(() => {
    if (activeTab !== "vouchers" || activeVoucherType !== "sale") return;

    // Direct Sale's purchase links are loaded only when the user opens the
    // tagging flow. Fetching 100 decorated purchase rows on every Sale tab
    // visit was unnecessary and added avoidable memory pressure at startup.
    const shouldLoadPurchaseRows = formData.sale_type !== "direct" && formData.against_purchase_enabled;
    if (!shouldLoadPurchaseRows) {
      setSalePurchaseRows([]);
      return;
    }

    loadSalePurchaseRows();
  }, [
    activeTab,
    activeVoucherType,
    formData.sale_type,
    formData.farmer_id,
    formData.against_purchase_enabled,
    formData.against_purchase_farmer_id,
    formData.company_account_id,
    formData.product_id,
    formData.warehouse_id,
    editId,
  ]);

  // Report rows: page/filter changes. Server-paged reports (including Sale,
  // Purchase and Profit/Loss) reload the requested page; party ledgers remain
  // client-paged for fast navigation.
  useEffect(() => {
    if (activeTab !== "reports") return;
    const timer = window.setTimeout(() => {
      loadReport();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [activeTab, activeReport, reportPage, globalSearch, reportFilters.farmer_id, reportFilters.company_account_id, reportFilters.warehouse_id, reportFilters.sale_buyer_id, reportFilters.sale_company_account_id, reportFilters.sale_journey_token, reportFilters.sale_lorry_no, reportFilters.sale_bill_no, reportFilters.details_of_deduction, reportFilters.profit_loss_mode, reportFilters.profit_from_date, reportFilters.profit_to_date, reportFilters.profit_location_id, reportFilters.profit_employee_id, reportFilters.profit_farmer_id]);

  useEffect(() => {
    if (activeTab !== "reports" || activeReport !== "profit-loss" || profitLossMode !== "warehouse") return;
    let active = true;
    const params = {};
    if (reportFilters.profit_from_date) params.from_date = reportFilters.profit_from_date;
    if (reportFilters.profit_to_date) params.to_date = reportFilters.profit_to_date;
    API.get("/api/warehouse-trading/profit-loss-overheads", { params })
      .then((response) => {
        if (active) setProfitLossOverheads(response.data || { expenses: [], rents: [], adjustments: [] });
      })
      .catch((error) => {
        console.error("Failed to load warehouse profit/loss overheads:", error);
        if (active) setProfitLossOverheads({ expenses: [], rents: [], adjustments: [] });
      });
    return () => { active = false; };
  }, [activeTab, activeReport, profitLossMode, reportFilters.profit_from_date, reportFilters.profit_to_date]);

  // Filter options are independent of pagination. Never reload them just
  // because the user moves from page 1 to page 2.
  useEffect(() => {
    if (activeTab !== "reports") return;
    const timer = window.setTimeout(() => {
      loadReportFilterOptions();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [activeTab, activeReport, reportFilters.farmer_id, reportFilters.company_account_id, reportFilters.warehouse_id, reportFilters.sale_buyer_id, reportFilters.profit_from_date, reportFilters.profit_to_date, reportFilters.profit_location_id, reportFilters.profit_employee_id, reportFilters.profit_farmer_id]);

  useEffect(() => {
    // Keep bill-wise detail panels hidden by default. Press F5 to reveal and
    // refresh the selected party ledger when detailed bill information is needed.
    setShowPurchaseBillWise(false);
    setShowSaleBillWise(false);
  }, [activeReport]);

  useEffect(() => {
    const handleArrowNavigation = (event) => {
      const { key, target } = event;
      if (!target || !target.closest || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return;
      if (!target.matches("input, select, textarea") || event.metaKey || event.ctrlKey || event.altKey) return;

      const root = activeTab === "vouchers"
        ? (voucherPanelRef.current || arrowNavRootRef.current)
        : (reportPanelRef.current || arrowNavRootRef.current);
      if (!root || !root.contains(target)) return;

      const focusableElements = getArrowFocusableInputs(root);
      const index = focusableElements.indexOf(target);
      if (index === -1) return;

      const currentRect = target.getBoundingClientRect();
      const currentCenterX = currentRect.left + currentRect.width / 2;
      const currentCenterY = currentRect.top + currentRect.height / 2;
      let candidate = null;
      let bestScore = Number.POSITIVE_INFINITY;

      focusableElements.forEach((element, elementIndex) => {
        if (elementIndex === index) return;
        const rect = element.getBoundingClientRect();
        const elementCenterX = rect.left + rect.width / 2;
        const elementCenterY = rect.top + rect.height / 2;

        let score = Number.POSITIVE_INFINITY;
        if (key === "ArrowRight") {
          if (rect.left <= currentRect.left + 1) return;
          score = (rect.left - currentRect.right) + Math.abs(elementCenterY - currentCenterY) * 0.2;
        } else if (key === "ArrowLeft") {
          if (rect.right >= currentRect.right - 1) return;
          score = (currentRect.left - rect.right) + Math.abs(elementCenterY - currentCenterY) * 0.2;
        } else if (key === "ArrowDown") {
          if (rect.top <= currentRect.top + 1) return;
          score = (rect.top - currentRect.bottom) + Math.abs(elementCenterX - currentCenterX) * 0.15;
        } else if (key === "ArrowUp") {
          if (rect.bottom >= currentRect.bottom - 1) return;
          score = (currentRect.top - rect.bottom) + Math.abs(elementCenterX - currentCenterX) * 0.15;
        }

        if (score < bestScore) {
          bestScore = score;
          candidate = element;
        }
      });

      if (candidate) {
        event.preventDefault();
        candidate.focus({ preventScroll: true });
        if (typeof candidate.select === "function" && target.tagName !== "SELECT") {
          candidate.select();
        }
      }
    };

    document.addEventListener("keydown", handleArrowNavigation);
    return () => document.removeEventListener("keydown", handleArrowNavigation);
  }, []);

  useEffect(() => {
    const handleLedgerRefresh = (event) => {
      if (event.key !== "F5" || activeTab !== "reports") return;
      if (activeReport !== "purchase-party-ledger" && activeReport !== "sale-party-ledger") return;
      event.preventDefault();
      if (activeReport === "purchase-party-ledger") setShowPurchaseBillWise(true);
      if (activeReport === "sale-party-ledger") setShowSaleBillWise(true);
      loadReport();
    };
    window.addEventListener("keydown", handleLedgerRefresh);
    return () => window.removeEventListener("keydown", handleLedgerRefresh);
  }, [activeTab, activeReport, reportFilters.farmer_id, reportFilters.warehouse_id, reportFilters.company_account_id, reportFilters.sale_buyer_id, reportFilters.sale_company_account_id, reportFilters.sale_journey_token, reportFilters.sale_lorry_no, reportFilters.sale_bill_no]);

  useEffect(() => {
    const handleF2Key = (event) => {
      if (event.key !== "F2" || activeTab !== "vouchers" || activeVoucherType !== "sale") return;
      event.preventDefault();
      setShowSaleDeductionModal(true);
    };
    window.addEventListener("keydown", handleF2Key);
    return () => window.removeEventListener("keydown", handleF2Key);
  }, [activeTab, activeVoucherType]);

  useEffect(() => {
    const handleF10TagPurchaseKey = (event) => {
      if (event.key !== "F10" && event.code !== "F10") return;
      if (showSalePurchaseTagModal) return;

      // When Sale Summary preview is open, F10 must operate on that exact sale.
      // This keeps the preview flow independent of the currently selected report row.
      if (showSalePreview && salePreviewRow) {
        event.preventDefault();
        void openSalePurchaseTagging(salePreviewRow);
        return;
      }

      if (activeTab === "vouchers" && activeVoucherType === "sale" && String(formData.sale_type || "direct").toLowerCase() === "direct") {
        event.preventDefault();
        void openSalePurchaseTagging(formData);
        return;
      }
      if (activeTab === "reports" && activeReport === "sale" && (salePreviewRow || selectedSaleReportRow)) {
        event.preventDefault();
        void openSalePurchaseTagging(selectedSaleReportRow || salePreviewRow);
      }
    };
    window.addEventListener("keydown", handleF10TagPurchaseKey);
    return () => window.removeEventListener("keydown", handleF10TagPurchaseKey);
  }, [activeTab, activeVoucherType, activeReport, formData, salePreviewRow, selectedSaleReportRow, showSalePurchaseTagModal, showSalePreview]);

  useEffect(() => {
    const handleF5TaggedPurchaseKey = (event) => {
      if (event.key !== "F5") return;

      // In Sale Summary preview, F5 should open the same sale's tagging
      // window and immediately show the previously tagged purchase bills.
      if (showSalePreview && salePreviewRow) {
        event.preventDefault();
        void (async () => {
          await openSalePurchaseTagging(salePreviewRow);
          setShowTaggedSalePurchases(true);
        })();
        return;
      }

      if (!showSalePurchaseTagModal) return;
      event.preventDefault();
      setShowTaggedSalePurchases(true);
    };
    window.addEventListener("keydown", handleF5TaggedPurchaseKey);
    return () => window.removeEventListener("keydown", handleF5TaggedPurchaseKey);
  }, [showSalePurchaseTagModal, showSalePreview, salePreviewRow]);

  useEffect(() => {
    const loadSaleTransportCharge = async () => {
      if (!showSaleDeductionModal) return;
      const biltiId = selectedSalePassBill?.bilti_id;
      if (!biltiId) {
        if (!formData.transport_charge) {
          setFormData((prev) => ({ ...prev, transport_charge: "" }));
        }
        return;
      }
      try {
        const response = await API.get(`/api/transport-bilti/${biltiId}`);
        const amount = toNumber(response.data?.gross_freight || response.data?.transport_charge || response.data?.net_amount || response.data?.payable_amount || 0);
        setFormData((prev) => ({
          ...prev,
          transport_charge: amount > 0 ? amount.toFixed(2) : prev.transport_charge,
        }));
      } catch (err) {
        // Keep manual value if transport lookup fails.
      }
    };
    loadSaleTransportCharge();
  }, [showSaleDeductionModal, selectedSalePassBill?.bilti_id]);

  // Sale Preview modal already loads the complete /sale/:id/summary response.
  // Do not issue a second identical summary request here; it caused duplicate
  // 6-13 second network waits when the preview was opened.
  useEffect(() => {
    if (!showSalePreview) return;
    setSaleTransportMode("auto");
    setSaleTransportManualAmount("0.00");
  }, [showSalePreview, salePreviewRow]);

  useEffect(() => {
    const handleF5SaleKey = (event) => {
      if (event.key !== "F5" || showSalePurchaseTagModal || showSalePreview || salePreviewRow || activeTab !== "vouchers" || activeVoucherType !== "sale") return;
      event.preventDefault();
      setShowSaleAdjustedModal(true);
    };
    window.addEventListener("keydown", handleF5SaleKey);
    return () => window.removeEventListener("keydown", handleF5SaleKey);
  }, [activeTab, activeVoucherType, showSalePurchaseTagModal, showSalePreview, salePreviewRow]);

  useEffect(() => {
    if (activeTab !== "vouchers" || activeVoucherType !== "sale" || formData.sale_type === "direct" || !formData.warehouse_id || !formData.product_id) {
      setAvailableSaleStock(null);
      return;
    }

    let cancelled = false;
    API
      .get("/api/wh-vouchers/available-sale-stock", {
        params: {
          warehouse_id: formData.warehouse_id,
          product_id: formData.product_id,
          exclude_sale_id: editId || undefined,
        },
      })
      .then((res) => {
        if (!cancelled) setAvailableSaleStock(res.data?.stock_qty ?? null);
      })
      .catch(() => {
        if (!cancelled) setAvailableSaleStock(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, activeVoucherType, formData.sale_type, formData.warehouse_id, formData.product_id, editId]);

  // Farmer Master is updated from a separate page. Keep the trading dropdowns
  // fresh even when the other voucher masters are restored from sessionStorage.
  const refreshFarmerMaster = async () => {
    try {
      const response = await API.get("/api/farmers");
      const latestFarmers = Array.isArray(response.data) ? response.data : [];
      setFarmers(latestFarmers);

      // Keep cached voucher bundles in sync without making unrelated cached
      // master data appear newer than it really is.
      try {
        for (let index = 0; index < sessionStorage.length; index += 1) {
          const key = sessionStorage.key(index);
          if (!key || !key.startsWith("warehouseTradingMasterData:v6:")) continue;
          const cached = JSON.parse(sessionStorage.getItem(key) || "null");
          if (!cached?.data) continue;
          cached.data.farmers = latestFarmers;
          sessionStorage.setItem(key, JSON.stringify(cached));
        }
      } catch {}

      return latestFarmers;
    } catch (error) {
      console.error("Failed to refresh Farmer Master for Warehouse Trading:", error);
      return null;
    }
  };

  const loadData = async ({ force = false } = {}) => {
    if (!force && masterDataLoadedRef.current) return;
    if (!force && masterLoadPromiseRef.current) return masterLoadPromiseRef.current;

    const run = (async () => {
      const baseRequiredMasters = activeVoucherType === "purchase"
        ? ["warehouses", "farmers", "companyAccounts", "consignees", "products", "employees", "locations"]
        : activeVoucherType === "sale"
          ? ["warehouses", "farmers", "buyerNames", "companies", "companyAccounts", "consignees", "products", "employees", "locations"]
          : activeVoucherType === "payment"
            ? ["warehouses", "farmers", "companyAccounts", "employees", "locations"]
            : activeVoucherType === "receipt"
              ? ["warehouses", "buyerNames", "companies", "companyAccounts"]
              : [];
      // Profit/Loss needs the full party lists regardless of the selected voucher type.
      const requiredMasters = activeTab === "reports" && activeReport === "profit-loss"
        ? [...new Set([...baseRequiredMasters, "buyerNames", "companies", "consignees", "farmers"])]
        : baseRequiredMasters;
      const cacheKey = `warehouseTradingMasterData:v6:${activeVoucherType}:${activeTab === "reports" && activeReport === "profit-loss" ? "profit-loss" : "vouchers"}`;

      // Reuse only the data bundle required by the currently visible section.
      if (!force) {
        try {
          const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
          if (cached?.data && Date.now() - Number(cached.time || 0) < 30 * 60 * 1000) {
            const data = cached.data;
            setWarehouses(Array.isArray(data.warehouses) ? data.warehouses : []);
            setFarmers(Array.isArray(data.farmers) ? data.farmers : []);
            setBuyerNames(Array.isArray(data.buyerNames) ? data.buyerNames : []);
            setCompanies(Array.isArray(data.companies) ? data.companies : []);
            setCompanyAccounts(Array.isArray(data.companyAccounts) ? data.companyAccounts : []);
            setConsignees(Array.isArray(data.consignees) ? data.consignees : []);
            setProducts(Array.isArray(data.products) ? data.products : []);
            setEmployees(Array.isArray(data.employees) ? data.employees : []);
            setLocations(Array.isArray(data.locations) ? data.locations : []);
            // The Farmer Master can change outside this page. Refresh just this
            // list so both manual Sale Voucher and Excel Preview show new names.
            if (requiredMasters.includes("farmers")) {
              await refreshFarmerMaster();
            }
            masterDataLoadedRef.current = true;
            return;
          }
        } catch {}
      }

      const token = ++masterLoadTokenRef.current;
      try {
        const masterEndpoints = {
          warehouses: "/api/warehouses",
          farmers: "/api/farmers",
          buyerNames: "/api/buyer-names",
          companies: "/api/companies",
          companyAccounts: "/api/company-accounts",
          consignees: "/api/consignee-names",
          products: "/api/products",
          employees: "/api/employees",
          locations: "/api/locations",
        };
        const results = await Promise.allSettled(requiredMasters.map((key) => API.get(masterEndpoints[key])));
        const dataOf = (index) => {
          const result = results[index];
          return result?.status === "fulfilled" ? result.value.data : [];
        };
        const dataByKey = Object.fromEntries(requiredMasters.map((key, index) => [key, dataOf(index)]));
        if (token !== masterLoadTokenRef.current) return;
        const data = {
          warehouses: Array.isArray(dataByKey.warehouses) ? dataByKey.warehouses : [],
          farmers: Array.isArray(dataByKey.farmers) ? dataByKey.farmers : [],
          buyerNames: Array.isArray(dataByKey.buyerNames) ? dataByKey.buyerNames : [],
          companies: Array.isArray(dataByKey.companies) ? dataByKey.companies : [],
          companyAccounts: Array.isArray(dataByKey.companyAccounts) ? dataByKey.companyAccounts : [],
          consignees: Array.isArray(dataByKey.consignees) ? dataByKey.consignees : [],
          products: Array.isArray(dataByKey.products) ? dataByKey.products : [],
          employees: Array.isArray(dataByKey.employees) ? dataByKey.employees : [],
          locations: Array.isArray(dataByKey.locations) ? dataByKey.locations : [],
        };
        setWarehouses(data.warehouses);
        setFarmers(data.farmers);
        setBuyerNames(data.buyerNames);
        setCompanies(data.companies);
        setCompanyAccounts(data.companyAccounts);
        setConsignees(data.consignees);
        setProducts(data.products);
        setEmployees(data.employees);
        setLocations(data.locations);
        masterDataLoadedRef.current = true;
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify({
            time: Date.now(),
            data,
          }));
        } catch {}
      } catch (err) {
        if (token === masterLoadTokenRef.current) console.error(err);
      }
    })();

    if (!force) masterLoadPromiseRef.current = run;
    try {
      return await run;
    } finally {
      if (!force) masterLoadPromiseRef.current = null;
    }
  };

  // If the user creates a Farmer in another browser tab and returns to Sale,
  // refresh the dropdown list without requiring a full page reload.
  useEffect(() => {
    if (activeTab !== "vouchers" || activeVoucherType !== "sale") return undefined;
    const refreshOnFocus = () => { refreshFarmerMaster(); };
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, [activeTab, activeVoucherType]);

  const loadWarehouseStockReport = async () => {
    const token = ++reportLoadTokenRef.current;
    try {
      const res = await API.get("/api/wh-vouchers/report/warehouse-stock");
      if (token !== reportLoadTokenRef.current) return;
      setWarehouseStockReport(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      if (token !== reportLoadTokenRef.current) return;
      console.error(err);
      setWarehouseStockReport([]);
    }
  };

  const fetchNextVoucherNo = async (type) => {
    try {
      setVoucherNumberLoading(true);
      const res = await API.get(`/api/wh-vouchers/next-voucher-no`, { params: { type } });
      if (res.data?.voucher_no) {
        setFormData((prev) => ({ ...prev, voucher_no: prev.voucher_no || res.data.voucher_no }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setVoucherNumberLoading(false);
    }
  };

  const loadPaymentFarmers = async (companyAccountId, warehouseId = "", excludePaymentId = "") => {
    const account = String(companyAccountId || "").trim();
    const warehouse = String(warehouseId || "").trim();
    if (!account) {
      setAccountFarmers([]);
      setPaymentWarehouses([]);
      return [];
    }
    const excludePayment = String(excludePaymentId || "").trim();
    const key = `${account}::${warehouse}::${excludePayment}`;
    const cached = paymentFarmersCacheRef.current.get(key);
    if (cached && Date.now() - cached.time < 60000) {
      setAccountFarmers(cached.farmers || []);
      if (!warehouse && Array.isArray(cached.warehouse_ids)) {
        const ids = new Set(cached.warehouse_ids.map(String));
        setPaymentWarehouses(warehouses.filter((w) => ids.has(String(w.id || w._id))));
      }
      return cached.farmers || [];
    }
    const inFlight = paymentFarmersInFlightRef.current.get(key);
    if (inFlight) return inFlight;
    const request = API.get(`/api/wh-vouchers/farmers-by-account/${account}`, {
      params: {
        ...(warehouse ? { warehouse_id: warehouse } : {}),
        ...(excludePayment ? { exclude_payment_id: excludePayment } : {}),
      },
    })
      .then((res) => {
        const farmersResult = Array.isArray(res.data) ? res.data : [];
        const warehouseIds = [...new Set(farmersResult.flatMap((f) => Array.isArray(f.warehouse_ids) ? f.warehouse_ids : []))];
        const data = { farmers: farmersResult, warehouse_ids: warehouseIds, time: Date.now() };
        paymentFarmersCacheRef.current.set(key, data);
        setAccountFarmers(farmersResult);
        if (!warehouse) {
          const ids = new Set(warehouseIds.map(String));
          setPaymentWarehouses(warehouses.filter((w) => ids.has(String(w.id || w._id))));
        }
        return farmersResult;
      })
      .finally(() => paymentFarmersInFlightRef.current.delete(key));
    paymentFarmersInFlightRef.current.set(key, request);
    return request;
  };

  const loadPendingReceiptBuyers = async (companyAccountId = "", warehouseId = "", excludeReceiptId = "") => {
    const account = String(companyAccountId || "").trim();
    const warehouse = String(warehouseId || "").trim();
    const exclude = String(excludeReceiptId || "").trim();
    if (!account) {
      setPendingReceiptBuyers([]);
      return [];
    }
    const key = `${account}::${warehouse}::${exclude}`;
    const cached = receiptBuyersCacheRef.current.get(key);
    if (cached && Date.now() - cached.time < 15000) {
      setPendingReceiptBuyers(cached.rows || []);
      return cached.rows || [];
    }
    const inFlight = receiptBuyersInFlightRef.current.get(key);
    if (inFlight) return inFlight;
    const request = API.get("/api/wh-vouchers/receipt-pending-buyers", {
      params: { company_account_id: account, warehouse_id: warehouse || undefined, exclude_receipt_id: exclude || undefined },
    }).then((res) => {
      const rows = Array.isArray(res.data) ? res.data : [];
      receiptBuyersCacheRef.current.set(key, { time: Date.now(), rows });
      setPendingReceiptBuyers(rows);
      return rows;
    }).catch((err) => {
      console.error(err);
      setPendingReceiptBuyers([]);
      return [];
    }).finally(() => receiptBuyersInFlightRef.current.delete(key));
    receiptBuyersInFlightRef.current.set(key, request);
    return request;
  };

  useEffect(() => {
    if (activeVoucherType === "receipt" && formData.company_account_id) {
      loadPendingReceiptBuyers(formData.company_account_id, formData.warehouse_id, editId);
    }
  }, [activeVoucherType, formData.company_account_id, formData.warehouse_id, editId]);

  const loadOutstanding = async (partyType, partyId, warehouseId = null, excludePaymentId = null, companyAccountId = null) => {
    if (!partyType || !partyId) {
      setPartyOutstanding(null);
      return null;
    }

    const warehouse = warehouseId || formData.warehouse_id || "";
    const key = JSON.stringify({
      partyType,
      partyId: String(partyId),
      warehouse: String(warehouse),
      excludePaymentId: String(excludePaymentId || ""),
      companyAccountId: String(companyAccountId || ""),
    });

    const cached = outstandingCacheRef.current.get(key);
    if (cached && Date.now() - cached.time < 10000) {
      setPartyOutstanding(cached.data || null);
      return cached.data || null;
    }

    const inFlight = outstandingInFlightRef.current.get(key);
    if (inFlight) return inFlight;

    const request = (async () => {
      try {
        const params = { party_type: partyType, id: partyId };
        if (warehouse) params.warehouse_id = warehouse;
        if (excludePaymentId) params.exclude_payment_id = excludePaymentId;
        if (companyAccountId) params.company_account_id = companyAccountId;
        const res = await API.get(`/api/wh-vouchers/outstanding`, { params });
        const data = res.data || null;
        outstandingCacheRef.current.set(key, { time: Date.now(), data });
        setPartyOutstanding(data);
        return data;
      } catch (err) {
        console.error(err);
        setPartyOutstanding(null);
        return null;
      } finally {
        outstandingInFlightRef.current.delete(key);
      }
    })();

    outstandingInFlightRef.current.set(key, request);
    return request;
  };

  const loadVouchers = async () => {
    const token = ++voucherLoadTokenRef.current;
    try {
      if (!hasPermission(user, voucherPermissionMap[activeVoucherType])) {
        if (token !== voucherLoadTokenRef.current) return;
        setList([]);
        setVoucherPageInfo({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1, hasMore: false });
        return;
      }

      const params = {
        page: voucherPage,
        limit: PAGE_SIZE,
        order: voucherSortAsc ? "asc" : "desc",
      };
      const search = String(globalSearch || "").trim();
      if (search) params.search = search;

      const requestKey = JSON.stringify({ type: activeVoucherType, params });
      let request = voucherInFlightRef.current.get(requestKey);
      if (!request) {
        request = API.get(`/api/wh-vouchers/${activeVoucherType}`, { params }).finally(() => {
          voucherInFlightRef.current.delete(requestKey);
        });
        voucherInFlightRef.current.set(requestKey, request);
      }
      const res = await request;
      if (token !== voucherLoadTokenRef.current) return;

      const payload = res.data || {};
      const rows = Array.isArray(payload) ? payload : (Array.isArray(payload.data) ? payload.data : []);
      const pagination = Array.isArray(payload) ? null : payload.pagination;
      setList(rows);
      setVoucherPageInfo({
        page: pagination?.page || voucherPage,
        pageSize: pagination?.pageSize || PAGE_SIZE,
        total: Number(pagination?.total ?? rows.length),
        totalPages: Math.max(1, Number(pagination?.totalPages || Math.ceil(Number(pagination?.total ?? rows.length) / PAGE_SIZE))),
        hasMore: Boolean(pagination?.hasMore),
      });
    } catch (err) {
      if (token !== voucherLoadTokenRef.current) return;
      console.error(err);
      setList([]);
      setVoucherPageInfo({ page: voucherPage, pageSize: PAGE_SIZE, total: 0, totalPages: 1, hasMore: false });
    }
  };

  const addWarehouseLoadingBill = (row) => {
    const saleId = String(row?.id || row?._id || "");
    if (!saleId || warehouseLoadingAllocations.some((item) => item.sale_id === saleId)) return;
    if (warehouseLoadingForm.warehouse_id && String(row.warehouse_id || "") !== String(warehouseLoadingForm.warehouse_id)) {
      alert("Select a Sale Bill from the same warehouse");
      return;
    }
    if (warehouseLoadingForm.product_id && String(row.product_id || "") !== String(warehouseLoadingForm.product_id)) {
      alert("Select a Sale Bill with the same product");
      return;
    }
    setWarehouseLoadingAllocations((current) => [...current, {
      sale_id: saleId,
      voucher_no: row.voucher_no || row.bill_no || "",
      buyer_name: row.buyer_name || row.company_name || "",
      product_id: String(row.product_id || ""),
      warehouse_id: String(row.warehouse_id || ""),
      quantity: String(toNumber(row.quantity || row.total_quantity || 0)),
    }]);
    setWarehouseLoadingForm((current) => ({
      ...current,
      warehouse_id: current.warehouse_id || String(row.warehouse_id || ""),
      product_id: current.product_id || String(row.product_id || ""),
    }));
  };

  const saveWarehouseLoading = async () => {
    const loadingQty = toNumber(warehouseLoadingForm.loading_qty);
    const allocatedQty = warehouseLoadingAllocations.reduce((sum, item) => sum + toNumber(item.quantity), 0);
    if (!warehouseLoadingForm.warehouse_id || !warehouseLoadingForm.product_id || !warehouseLoadingForm.lorry_no.trim() || loadingQty <= 0) {
      alert("Enter warehouse, product, lorry number and loading quantity");
      return;
    }
    if (!warehouseLoadingAllocations.length || Math.abs(allocatedQty - loadingQty) > 0.0001) {
      alert(`Tagged Sale Bill quantities must total ${formatDecimal4(loadingQty)}`);
      return;
    }
    setWarehouseLoadingSaving(true);
    try {
      const response = await API.post("/api/wh-vouchers/warehouse-loading", {
        ...warehouseLoadingForm,
        loading_qty: loadingQty,
        allocations: warehouseLoadingAllocations.map((item) => ({ sale_id: item.sale_id, quantity: toNumber(item.quantity) })),
      });
      reportDataCacheRef.current.clear();
      alert(`Warehouse loading ${response.data?.voucher_no || ""} saved. Stock issued once: ${formatDecimal4(loadingQty)}.`);
      setShowWarehouseLoadingModal(false);
      setWarehouseLoadingAllocations([]);
      setWarehouseLoadingForm({ date: new Date().toISOString().slice(0, 10), warehouse_id: "", product_id: "", lorry_no: "", loading_qty: "", description: "" });
      await loadVouchers();
      if (activeTab === "reports") {
        setActiveReport("warehouse-stock");
        await loadReport("warehouse-stock", 1);
      }
    } catch (error) {
      alert(error?.response?.data?.error || "Failed to save warehouse loading");
    } finally {
      setWarehouseLoadingSaving(false);
    }
  };

  const loadSalePurchaseRows = async (targetSale = null) => {
    try {
      if (!hasPermission(user, voucherPermissionMap.purchase)) {
        setSalePurchaseRows([]);
        return;
      }
      const source = targetSale || formData || {};
      const isDirectSale = String(source.sale_type || "direct").toLowerCase() === "direct";
      const farmerId = isDirectSale ? (source.farmer_id || source.against_purchase_farmer_id || undefined) : (source.against_purchase_farmer_id || undefined);
      const consigneeId =
        source.consignee_id ||
        source?.consignee?.id ||
        salePreviewSummary?.sale?.consignee_id ||
        salePreviewSummary?.consignee_id ||
        "";
      const purchaseParams = {
        page: 1, limit: 100, lookup: 1, order: "asc",
        warehouse_id: source.warehouse_id || undefined,
        farmer_id: farmerId,
        product_id: source.product_id || undefined,
        consignee_id: consigneeId || undefined,
      };
      // For Direct Sale the buyer account is not the purchase-party account.
      // Keep the farmer/warehouse/product match, but do not hide valid purchase
      // bills because their company_account_id differs from the sale buyer.
      if (!isDirectSale && source.company_account_id) {
        purchaseParams.company_account_id = source.company_account_id;
      }
      const res = await API.get("/api/wh-vouchers/purchase", { params: purchaseParams });
      const payload = res.data || {};
      const rows = Array.isArray(payload) ? payload : (Array.isArray(payload.data) ? payload.data : []);
      setSalePurchaseRows(rows);
    } catch (err) {
      console.error(err);
      setSalePurchaseRows([]);
    }
  };

  const loadReportFilterOptions = async (reportType = activeReport, filters = reportFilters) => {
    if (reportType === "profit-loss") {
      try {
        const params = { type: "profit-loss" };
        if (filters.profit_from_date) params.from_date = filters.profit_from_date;
        if (filters.profit_to_date) params.to_date = filters.profit_to_date;
        // Keep dropdown options complete. Selecting Buyer/Consignee/Farmer
        // must not shrink the option list for the other dropdowns. The selected
        // values are applied only to the Profit/Loss report query itself.

        const cacheKey = JSON.stringify({ reportType, params });
        const cached = reportFilterCacheRef.current.get(cacheKey);
        if (cached && Date.now() - cached.time < 5 * 60 * 1000) {
          setProfitLossFilterOptions(cached.data || { buyers: [], consignees: [], farmers: [], dates: [] });
          return;
        }

        const inFlight = reportFilterInFlightRef.current.get(cacheKey);
        if (inFlight) {
          const data = await inFlight;
          if (data) setProfitLossFilterOptions(data);
          return;
        }

        const request = API.get("/api/wh-vouchers/report/filter-options", { params })
          .then((res) => ({
            buyers: Array.isArray(res.data?.buyers) ? res.data.buyers : [],
            consignees: Array.isArray(res.data?.consignees) ? res.data.consignees : [],
            farmers: Array.isArray(res.data?.farmers) ? res.data.farmers : [],
            dates: Array.isArray(res.data?.dates) ? res.data.dates : [],
          }))
          .finally(() => {
            reportFilterInFlightRef.current.delete(cacheKey);
          });
        reportFilterInFlightRef.current.set(cacheKey, request);
        const data = await request;
        reportFilterCacheRef.current.set(cacheKey, { time: Date.now(), data });
        setProfitLossFilterOptions(data);
      } catch (err) {
        console.error("Failed to load Profit/Loss filter options:", err);
        setProfitLossFilterOptions({ buyers: [], consignees: [], farmers: [], dates: [] });
      }
      return;
    }

    const supported = ["purchase", "purchase-party-ledger", "sale", "sale-party-ledger", "sale-followup", "sale-journey"].includes(reportType);
    if (!supported) {
      setReportFilterOptions({ account_ids: [], warehouse_ids: [], farmer_ids: [], buyer_ids: [], accounts: [], warehouses: [], farmers: [], buyers: [] });
      return;
    }
    try {
      const params = {};
      if (filters.company_account_id) params.company_account_id = filters.company_account_id;
      if (filters.warehouse_id) params.warehouse_id = filters.warehouse_id;
      const saleFilterReport = ["sale", "sale-party-ledger", "sale-followup", "sale-journey"].includes(reportType);
      if (!saleFilterReport && filters.farmer_id) params.farmer_id = filters.farmer_id;
      if (saleFilterReport && filters.sale_buyer_id) params.buyer_id = filters.sale_buyer_id;

      const cacheKey = JSON.stringify({ reportType, params });
      const cached = reportFilterCacheRef.current.get(cacheKey);
      if (cached && Date.now() - cached.time < 5 * 60 * 1000) {
        setReportFilterOptions(cached.data);
        return;
      }

      const inFlight = reportFilterInFlightRef.current.get(cacheKey);
      if (inFlight) {
        const data = await inFlight;
        if (data) setReportFilterOptions(data);
        return;
      }

      const request = API
        .get("/api/wh-vouchers/report/filter-options", {
          params: { ...params, type: reportType }
        })
        .then((res) => {
          const nextData = {
            account_ids: Array.isArray(res.data?.account_ids) ? res.data.account_ids : [],
            warehouse_ids: Array.isArray(res.data?.warehouse_ids) ? res.data.warehouse_ids : [],
            farmer_ids: Array.isArray(res.data?.farmer_ids) ? res.data.farmer_ids : [],
            buyer_ids: Array.isArray(res.data?.buyer_ids) ? res.data.buyer_ids : [],
            accounts: Array.isArray(res.data?.accounts) ? res.data.accounts : [],
            warehouses: Array.isArray(res.data?.warehouses) ? res.data.warehouses : [],
            farmers: Array.isArray(res.data?.farmers) ? res.data.farmers : [],
            buyers: Array.isArray(res.data?.buyers) ? res.data.buyers : [],
          };
          reportFilterCacheRef.current.set(cacheKey, { time: Date.now(), data: nextData });
          return nextData;
        })
        .finally(() => {
          reportFilterInFlightRef.current.delete(cacheKey);
        });

      reportFilterInFlightRef.current.set(cacheKey, request);
      const nextData = await request;
      setReportFilterOptions(nextData);
    } catch (err) {
      console.error("Failed to load Trading report filters:", err);
      setReportFilterOptions({ account_ids: [], warehouse_ids: [], farmer_ids: [], buyer_ids: [], accounts: [], warehouses: [], farmers: [], buyers: [] });
    }
  };

  const loadReport = async (reportType = activeReport, page = reportPage, filters = reportFilters) => {
    const token = ++reportLoadTokenRef.current;
    // Keep report-type flags outside try/catch. The previous v8.9 build
    // declared isSaleReport inside try and then referenced it from catch,
    // which caused: "isSaleReport is not defined" and hid the real API error.
    const isPurchaseReport = ["purchase", "purchase-party-ledger"].includes(reportType);
    const isSaleReport = ["sale", "sale-party-ledger", "sale-followup", "sale-journey"].includes(reportType);
    const hasActivePurchaseFilters = Boolean(filters.farmer_id || filters.warehouse_id || filters.company_account_id);
    const normalizedSearch = String(globalSearch || "").trim();

    // Keep the currently rendered report visible while the fresh report loads.
    // This avoids a blank flash when switching reports.

    try {
      if (!hasPermission(user, reportPermissionMap[reportType])) {
        if (token !== reportLoadTokenRef.current) return;
        setReportData([]);
        setWarehouseStockReport([]);
        return;
      }
      const endpoint = reportEndpointMap[reportType] || reportType;
      const params = {};
      if (isPurchaseReport || isSaleReport) {
        if (isPurchaseReport && filters.farmer_id) params.farmer_id = filters.farmer_id;
        if (filters.warehouse_id) params.warehouse_id = filters.warehouse_id;
        if (filters.company_account_id) params.company_account_id = filters.company_account_id;
      }
      if (isPurchaseReport && normalizedSearch) {
        params.search = normalizedSearch;
      }
      if (isSaleReport && filters.sale_buyer_id) {
        params.buyer_id = filters.sale_buyer_id;
      }
      if (reportType === "purchase-party-ledger" && filters.details_of_deduction) {
        params.details_of_deduction = 1;
      }
      // Search must be executed by MongoDB before pagination. Otherwise the
      // old UI searched only the currently loaded 15 rows.
      if (["sale", "purchase", "payment"].includes(reportType) && normalizedSearch) {
        params.search = normalizedSearch;
      }
      if (reportType === "profit-loss") {
        params.mode = filters.profit_loss_mode || "direct";
        if (filters.profit_from_date) params.from_date = filters.profit_from_date;
        if (filters.profit_to_date) params.to_date = filters.profit_to_date;
        if (filters.profit_location_id) params.buyer_id = filters.profit_location_id;
        if (filters.profit_employee_id) params.consignee_id = filters.profit_employee_id;
        if (filters.profit_farmer_id) params.farmer_id = filters.profit_farmer_id;
        if (normalizedSearch) params.search = normalizedSearch;
      }
      if (reportType === "sale-journey") {
        if (filters.sale_journey_token) params.journey_token = filters.sale_journey_token;
        if (filters.sale_lorry_no) params.lorry_no = filters.sale_lorry_no;
        if (filters.sale_bill_no) params.bill_no = filters.sale_bill_no;
      }
      if (!params.company_account_id && filters.sale_company_account_id) {
        params.company_account_id = filters.sale_company_account_id;
      }

      const serverPagedReport = ["sale", "purchase", "payment", "warehouse-stock", "fifo-stock", "profit-loss"].includes(reportType);
      if (serverPagedReport) {
        params.page = page;
        params.page_size = PAGE_SIZE;
      }
      const reportCacheKey = JSON.stringify({
        reportType,
        params,
        page: serverPagedReport ? page : 1,
        search: normalizedSearch,
      });
      const cachedReport = reportDataCacheRef.current.get(reportCacheKey);
      if (cachedReport && Date.now() - cachedReport.time < 5 * 60 * 1000) {
        if (token === reportLoadTokenRef.current) {
          setReportData(cachedReport.rows);
          if (reportType === "warehouse-stock") setWarehouseStockReport(cachedReport.rows);
          setReportPageInfo(cachedReport.pageInfo);
        }
        return;
      }

      const inFlightReport = reportDataInFlightRef.current.get(reportCacheKey);
      if (inFlightReport) {
        const shared = await inFlightReport;
        if (token === reportLoadTokenRef.current && shared) {
          setReportData(shared.rows);
          if (reportType === "warehouse-stock") setWarehouseStockReport(shared.rows);
          setReportPageInfo(shared.pageInfo);
        }
        return;
      }

      // Keep large reports server-paged so the first click only loads one page.
      const reportRequest = API.get(`/api/wh-vouchers/report/${endpoint}`, { params });
      reportDataInFlightRef.current.set(reportCacheKey, reportRequest);
      const res = await reportRequest.finally(() => {
        reportDataInFlightRef.current.delete(reportCacheKey);
      });
      if (token !== reportLoadTokenRef.current) return;
      const payload = res.data || [];
      const rows = Array.isArray(payload) ? payload : Array.isArray(payload.data) ? payload.data : [];
      const pagination = Array.isArray(payload) ? null : payload.pagination || null;
      if (reportType === "warehouse-stock") {
        const nextPageInfo = {
          page: pagination?.page || page,
          pageSize: pagination?.pageSize || PAGE_SIZE,
          total: pagination?.total ?? rows.length,
          hasMore: Boolean(pagination?.hasMore),
        };
        if (rows.length <= PAGE_SIZE) {
          if (reportDataCacheRef.current.size >= 4 && !reportDataCacheRef.current.has(reportCacheKey)) {
            reportDataCacheRef.current.delete(reportDataCacheRef.current.keys().next().value);
          }
          reportDataCacheRef.current.set(reportCacheKey, { time: Date.now(), rows, pageInfo: nextPageInfo });
        }
        setWarehouseStockReport(rows);
        setReportData(rows);
        setReportPageInfo(nextPageInfo);
        return;
      }
      if (reportType === "purchase" && rows.length === 0 && hasActivePurchaseFilters && hasPermission(user, voucherPermissionMap.purchase)) {
        setReportData([]);
        return;
      }
      let nextPageInfo;
      if (serverPagedReport) {
        nextPageInfo = {
          page: pagination?.page || page,
          pageSize: pagination?.pageSize || PAGE_SIZE,
          total: pagination?.total ?? rows.length,
          hasMore: Boolean(pagination?.hasMore),
        };
      } else {
        nextPageInfo = {
          page: 1,
          pageSize: PAGE_SIZE,
          total: rows.length,
          hasMore: false,
        };
      }
      // Keep only small report pages in memory. Unpaged ledgers/follow-up
      // reports can contain many thousands of rows and should not accumulate
      // in this per-mount cache as users switch reports.
      if (serverPagedReport && rows.length <= PAGE_SIZE) {
        if (reportDataCacheRef.current.size >= 4 && !reportDataCacheRef.current.has(reportCacheKey)) {
          reportDataCacheRef.current.delete(reportDataCacheRef.current.keys().next().value);
        }
        reportDataCacheRef.current.set(reportCacheKey, { time: Date.now(), rows, pageInfo: nextPageInfo });
      }
      setReportData(rows);
      setReportPageInfo(nextPageInfo);
    } catch (err) {
      if (token !== reportLoadTokenRef.current) return;
      console.error(err);
      if (reportType === "warehouse-stock") {
        setWarehouseStockReport([]);
        setReportData([]);
        return;
      }
      if (reportType === "purchase" && hasPermission(user, voucherPermissionMap.purchase) && !hasActivePurchaseFilters) {
        try {
          const fallbackRes = await API.get("/api/wh-vouchers/purchase", { params: { page: 1, limit: PAGE_SIZE, order: "desc" } });
          if (token !== reportLoadTokenRef.current) return;
          const fallbackPayload = fallbackRes.data || [];
          setReportData(Array.isArray(fallbackPayload) ? fallbackPayload : (fallbackPayload.data || []));
          return;
        } catch (fallbackErr) {
          console.error(fallbackErr);
        }
      }
      if (reportType === "sale" && canUseSale) {
        try {
          // Only Sale Summary uses the sale-voucher fallback. Do not use it
          // for Party Ledger/Follow-up/Journey because those endpoints have
          // different response shapes.
          const fallbackRes = await API.get("/api/wh-vouchers/sale", {
            params: { page: page || 1, limit: PAGE_SIZE, order: "desc", ...params },
          });
          if (token !== reportLoadTokenRef.current) return;
          const fallbackPayload = fallbackRes.data || [];
          const fallbackRows = Array.isArray(fallbackPayload) ? fallbackPayload : (fallbackPayload.data || []);
          setReportData(fallbackRows);
          const fallbackPagination = Array.isArray(fallbackPayload) ? null : fallbackPayload.pagination;
          setReportPageInfo({
            page: fallbackPagination?.page || page || 1,
            pageSize: fallbackPagination?.pageSize || PAGE_SIZE,
            total: fallbackPagination?.total ?? fallbackRows.length,
            hasMore: Boolean(fallbackPagination?.hasMore),
          });
          return;
        } catch (fallbackSaleErr) {
          console.error("Sale report fallback failed:", fallbackSaleErr);
        }
      }
      setReportData([]);
    }
  };

  const handlePaymentModeChange = async (nextMode, opts = {}) => {
    const normalizedMode = normalizePaymentMode(nextMode);
    const amountVal = opts.amount !== undefined ? opts.amount : formData.amount;
    const farmerVal = opts.farmer_id !== undefined ? opts.farmer_id : formData.farmer_id;
    const warehouseVal = opts.warehouse_id !== undefined ? opts.warehouse_id : formData.warehouse_id;
    const companyAccountVal = opts.company_account_id !== undefined ? opts.company_account_id : formData.company_account_id;

    setFormData((prev) => ({
      ...prev,
      payment_mode: normalizedMode,
      reference_type: getPaymentReferenceType(normalizedMode),
      reference_id: normalizedMode === "new_reference" ? prev.reference_id : "",
    }));
    setPaymentAdjustments([]);
    setShowPaymentAdjustPopup(false);

    // Selecting "Against Purchase Bills" must not make a network request or
    // open the adjustment panel automatically. The user explicitly opens it.
    // Keep the values local until Open Adjustment is clicked.
  };

  const handleChange = (e) => {
    const { name, type, checked, value } = e.target;
    const fieldValue = type === "checkbox" ? checked : value;

    if (activeVoucherType === "payment" && name === "payment_mode") {
      handlePaymentModeChange(value, { amount: formData.amount, farmer_id: formData.farmer_id, warehouse_id: formData.warehouse_id, company_account_id: formData.company_account_id });
      return;
    }

    setFormData((prev) => {
      const next = { ...prev, [name]: fieldValue };
      // The Sale form's Quantity field is the editable source. Keep the
      // dispatch value in sync because saleDispatchQtyFromData prefers it.
      if (activeVoucherType === "sale" && name === "quantity") {
        next.dispatch_qty = fieldValue;
      }
      if (activeVoucherType === "sale" && ["gross_weight", "tare_weight"].includes(name)) {
        const netWeight = Math.max(toNumber(next.gross_weight) - toNumber(next.tare_weight), 0);
        if (netWeight > 0) {
          next.dispatch_qty = formatDecimal4(netWeight);
          next.quantity = formatDecimal4(netWeight);
        }
      }
      if (name === "warehouse_id") {
        const warehouse = warehouses.find((w) => String(w.id || w._id) === String(value));
        next.location_id = getRecordId(warehouse?.location_id);
        next.employee_id = getRecordId(warehouse?.employee_id) || prev.employee_id || "";
      }
      if (activeVoucherType === "sale" && name === "buyer_id") {
        next.company_id = value;
        next.consignee_id = "";
      }
      if (activeVoucherType === "sale" && name === "consignee_id") {
        const consignee = consignees.find((c) => String(c.id || c._id) === String(value));
        const linkedBuyerIds = getConsigneeBuyerIds(consignee);
        if (linkedBuyerIds.length) {
          const currentBuyer = String(prev.buyer_id || prev.company_id || "");
          const nextBuyer = linkedBuyerIds.includes(currentBuyer) ? currentBuyer : linkedBuyerIds[0];
          next.buyer_id = nextBuyer;
          next.company_id = nextBuyer;
        }
      }
      if (name === "voucher_no") {
        next.bill_no = value;
      }
      if (name === "date") {
        next.bill_date = value;
      }
      if (name === "description") {
        next.journey_note = value;
      }
      if (name === "lorry_no" && !next.journey_token && editId) {
        next.journey_token = buildJourneyToken();
      }
      if ((name === "date" || name === "bill_date") && !next.journey_token && editId) {
        next.journey_token = buildJourneyToken();
      }
      if (activeVoucherType === "sale" && name === "unloading_date") {
        const dueDays = toNumber(prev.due_days);
        if (value && dueDays > 0) {
          const parsed = new Date(`${value}T00:00:00Z`);
          if (!Number.isNaN(parsed.getTime())) {
            parsed.setUTCDate(parsed.getUTCDate() + dueDays);
            next.due_date = parsed.toISOString().slice(0, 10);
          }
        } else if (!dueDays) {
          next.due_date = "";
        }
      }
      if (activeVoucherType === "sale" && name === "due_days") {
        const unloadingDate = prev.unloading_date || "";
        next.due_date = unloadingDate && value ? (() => {
          const parsed = new Date(`${unloadingDate}T00:00:00Z`);
          if (Number.isNaN(parsed.getTime())) return unloadingDate;
          parsed.setUTCDate(parsed.getUTCDate() + toNumber(value));
          return parsed.toISOString().slice(0, 10);
        })() : next.due_date;
      }
      if (
        activeVoucherType === "sale" &&
        ["dispatch_qty", "gross_weight", "tare_weight", "quantity", "unloading_qty", "shortage_quantity", "rate"].includes(name)
      ) {
        const derivedDispatchQty = saleDispatchQtyFromData(next);
        const derivedShortageQty = Math.max(derivedDispatchQty - toNumber(next.unloading_qty), 0);
        next.shortage_quantity = formatDecimal4(derivedShortageQty);
        next.shortage_amount = formatMoney(derivedShortageQty * toNumber(next.rate));
        if (!editId) {
          next.amount = saleGrossAmountFromData(next).toFixed(2);
        }
      }
      if (activeVoucherType === "sale" && name === "cd_percent") {
        const gross = saleGrossAmountFromData(next);
        next.cd_amount = (gross * toNumber(value) / 100).toFixed(2);
      }
      if (activeVoucherType === "sale" && name === "sale_type") {
        next.against_purchase_enabled = false;
        next.against_purchase_farmer_id = "";
      }
      return next;
    });

    if (
      activeVoucherType === "sale" &&
      ["sale_type", "against_purchase_enabled", "against_purchase_farmer_id", "company_account_id", "product_id", "warehouse_id"].includes(name)
    ) {
      setSalePurchaseLinks([]);
    }

    if (activeVoucherType === "payment" && name === "company_account_id") {
      if (value) {
        loadPaymentFarmers(value, "", editId).catch((err) => {
          console.error("Failed to load payment account filters:", err);
          setAccountFarmers([]);
          setPaymentWarehouses([]);
        });
        setFormData((prev) => ({ ...prev, warehouse_id: "", farmer_id: "" }));
        setPartyOutstanding(null);
        setPaymentAdjustments([]);
        setShowPaymentAdjustPopup(false);
      } else {
        setAccountFarmers([]);
        setPaymentWarehouses([]);
        setPartyOutstanding(null);
        setPaymentAdjustments([]);
        setShowPaymentAdjustPopup(false);
      }
    }
    if (activeVoucherType === "payment" && name === "warehouse_id") {
      if (value && formData.company_account_id) {
        const selected = warehouses.find((w) => String(w.id || w._id) === String(value));
        if (selected) {
          setFormData((prev) => ({
            ...prev,
            location_id: prev.location_id || selected.location_id || "",
            employee_id: prev.employee_id || selected.employee_id || "",
            farmer_id: "",
          }));
        }
        loadPaymentFarmers(formData.company_account_id, value, editId).catch(() => setAccountFarmers([]));
        setPartyOutstanding(null);
        setPaymentAdjustments([]);
        setShowPaymentAdjustPopup(false);
      } else if (!value) {
        setAccountFarmers([]);
        setPartyOutstanding(null);
        setPaymentAdjustments([]);
        setShowPaymentAdjustPopup(false);
      }
    }
    if (activeVoucherType === "payment" && name === "farmer_id") {
      if (value) {
        loadOutstanding("farmer", value, formData.warehouse_id, editId, formData.company_account_id);
      } else {
        setPartyOutstanding(null);
      }
    }
    if (activeVoucherType === "receipt" && name === "company_id") {
      if (value) {
        loadOutstanding("company", value, formData.warehouse_id, null, formData.company_account_id).then(() => {
          if (toNumber(formData.amount) > 0) {
            setShowReceiptAdjustPopup(true);
          }
        });
      } else {
        setPartyOutstanding(null);
        setReceiptAdjustments([]);
        setShowReceiptAdjustPopup(false);
      }
    }
    if (activeVoucherType === "sale" && (name === "buyer_id" || name === "company_id")) {
      if (value) {
        loadOutstanding("company", value, formData.warehouse_id, null, formData.company_account_id);
      } else {
        setPartyOutstanding(null);
      }
    }
    if (name === "warehouse_id") {
      if (activeVoucherType === "payment" && formData.farmer_id && value) {
        loadOutstanding("farmer", formData.farmer_id, value, editId, formData.company_account_id);
      }
      if (activeVoucherType === "receipt") {
        loadPendingReceiptBuyers(formData.company_account_id, value, editId);
        if (formData.company_id) {
          loadOutstanding("company", formData.company_id, value, null, formData.company_account_id);
        }
      }
      if (activeVoucherType === "sale" && (formData.buyer_id || formData.company_id)) {
        loadOutstanding("company", formData.buyer_id || formData.company_id, value, null, formData.company_account_id);
      }
    }
    if (activeVoucherType === "receipt" && name === "company_account_id") {
      loadPendingReceiptBuyers(value, formData.warehouse_id, editId);
      if (formData.company_id) {
        loadOutstanding("company", formData.company_id, formData.warehouse_id, null, value);
      }
    }
    if (activeVoucherType === "sale" && name === "company_account_id" && (formData.company_id || formData.buyer_id)) {
      loadOutstanding("company", formData.company_id || formData.buyer_id, formData.warehouse_id, null, value);
    }
    if (activeVoucherType === "payment" && name === "amount") {
      // Amount entry must stay local. Do not open the adjustment panel or
      // trigger any report/ledger request automatically. The user can click
      // "Open Adjustment" when ready; Auto Adjust remains available there.
      if (toNumber(value) <= 0) {
        setPaymentAdjustments([]);
        setShowPaymentAdjustPopup(false);
      }
    }
    if (activeVoucherType === "receipt" && name === "amount") {
      if (toNumber(value) > 0 && formData.company_id) {
        setShowReceiptAdjustPopup(true);
      } else {
        setReceiptAdjustments([]);
        setShowReceiptAdjustPopup(false);
      }
    }
  };

  const buildWhatsappShareUrl = (message) => `https://wa.me/?text=${encodeURIComponent(message)}`;

  const sharePurchasePdfOnWhatsapp = async (voucherId, voucherNo, voucherDate) => {
    const response = await API.get(`/api/wh-vouchers/purchase/${voucherId}/pdf`, {
      responseType: "blob",
    });
    const pdfBlob = new Blob([response.data], { type: "application/pdf" });
    const fileName = `Purchase-Voucher-${voucherNo || voucherId}.pdf`;
    const pdfFile = new File([pdfBlob], fileName, { type: "application/pdf" });
    const whatsappMessage = [
      "Purchase voucher attached.",
      `Voucher No: ${voucherNo || voucherId}`,
      `Date: ${formatLedgerDate(voucherDate)}`,
    ].join("\n");

    const pdfUrl = window.URL.createObjectURL(pdfBlob);
    const link = document.createElement("a");
    link.href = pdfUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.parentNode.removeChild(link);
    window.open(buildWhatsappShareUrl(`${whatsappMessage}\nPlease attach the downloaded PDF in WhatsApp.`), "_blank", "noopener,noreferrer");
    window.URL.revokeObjectURL(pdfUrl);
  };

  const saveVoucher = async () => {
    if (!formData.voucher_no || !formData.date) {
      alert("Voucher no. and date are required");
      return;
    }
    if (activeVoucherType === "payment") {
      const paymentAmount = toNumber(formData.amount);
      const paymentMode = normalizePaymentMode(formData.payment_mode);
      if (!formData.farmer_id) {
        alert("Please select farmer");
        return;
      }
      if (paymentAmount <= 0) {
        alert("Please enter payment amount first");
        return;
      }
      if (paymentMode === "against" && Math.abs(paymentAdjustmentTotal - paymentAmount) > 0.0001) {
        setShowPaymentAdjustPopup(true);
        alert("Payment amount and adjustment amount must match before saving");
        return;
      }
    }
    if (activeVoucherType === "receipt") {
      const receiptAmount = toNumber(formData.amount);
      if (!formData.company_id) {
        alert("Please select company");
        return;
      }
      if (receiptAmount <= 0) {
        alert("Please enter receipt amount first");
        return;
      }
      if (Math.abs(receiptAdjustmentTotal - receiptAmount) > 0.0001) {
        setShowReceiptAdjustPopup(true);
        alert("Receipt amount and adjustment amount must match before saving");
        return;
      }
    }
    if (activeVoucherType === "sale") {
      if (!formData.warehouse_id) {
        alert("Please select warehouse");
        return;
      }
      if (formData.sale_type === "direct") {
        if (!formData.location_id) {
          alert("Please select location for direct sale");
          return;
        }
        if (!formData.farmer_id) {
          alert("Please select farmer for direct sale purchase entry");
          return;
        }
        if (!formData.consignee_id) {
          alert("Please select consignee for direct sale purchase entry");
          return;
        }
        if (toNumber(formData.direct_purchase_rate) <= 0) {
          alert("Please enter purchase rate for direct sale");
          return;
        }
      }
      if (!formData.company_account_id) {
        alert("Please select account");
        return;
      }
      if (formData.sale_type !== "direct" && formData.against_purchase_enabled) {
        if (!formData.against_purchase_farmer_id) {
          alert("Please select farmer for Against Purchase Bill");
          return;
        }
        if (salePurchaseLinks.length === 0 || againstPurchaseTotalQty <= 0) {
          alert("Please enter quantity against at least one farmer purchase bill");
          return;
        }
        const saleQty = saleDispatchQtyFromData(formData);
        if (againstPurchaseTotalQty > saleQty + 0.0001) {
          alert("Against purchase quantity cannot exceed sale quantity");
          return;
        }
      }
    }
    setLoading(true);
    try {
      const numericFields = [
        "quantity",
        "dispatch_qty",
        "shortage_quantity",
        "unloading_qty",
        "rate",
        "amount",
        "claim_amount",
        "other_deduction",
        "cd_percent",
        "cd_amount",
        "adjustment_amount",
        "tds_amount",
        "direct_purchase_rate",
        "direct_purchase_amount",
        "net_receivable_amount",
        "fifo_rate",
        "fifo_amount",
        "packet",
        "gross_weight",
        "tare_weight",
        "dhalta",
        "less_bags_weight",
        "moisture",
        "dunki",
        "fungus",
        "discolour",
        "others",
        "transport_charge",
        "net_weight",
        "bags_claim",
        "labour",
        "total_deduct_amount",
        "total_qty",
        "total_deduction",
        "net_amount_payable",
        "round_off",
        "gst_percent",
        "cgst_percent",
        "sgst_percent",
        "igst_percent",
        "gst_amount",
        "taxable_amount",
        "grand_total",
      ];
      const payload = { ...formData };
      numericFields.forEach((field) => {
        payload[field] = formData[field] ? Number(formData[field]) : 0;
      });
      if (activeVoucherType === "purchase") {
        payload.quantity = safePurchaseNetWeight;
        payload.net_weight = safePurchaseNetWeight;
        payload.total_qty = safePurchaseNetWeight;
        payload.claim_amount = purchaseClaimAmount;
        payload.bags_claim = purchaseClaimAmount;
        payload.cd_amount = toNumber(formData.cd_amount);
        payload.tds_amount = toNumber(formData.tds_amount);
        payload.other_deduction = toNumber(formData.other_deduction);
        payload.adjustment_amount = toNumber(formData.adjustment_amount);
        payload.transport_charge = toNumber(formData.transport_charge);
        payload.total_deduct_amount = purchaseTotalDeduction;
        payload.total_deduction = purchaseTotalDeduction;
        payload.gst_percent = purchaseGstDetails.gstPercent;
        payload.gst_type = purchaseGstDetails.gstType;
        payload.cgst_percent = purchaseGstDetails.cgstPercent;
        payload.sgst_percent = purchaseGstDetails.sgstPercent;
        payload.igst_percent = purchaseGstDetails.igstPercent;
        payload.gst_amount = purchaseGstDetails.gstAmount;
        payload.taxable_amount = purchaseGstDetails.taxableAmount;
        payload.grand_total = purchaseGrandTotal;
        payload.amount = purchaseNetPayable;
        payload.net_amount_payable = purchaseNetPayable;
        payload.location_id = payload.location_id || selectedWarehouse?.location_id || "";
      }
      if (activeVoucherType === "sale") {
        payload.buyer_id = payload.buyer_id || payload.company_id || "";
        payload.company_id = payload.buyer_id;
        payload.dispatch_qty = saleDispatchQtyFromData(formData);
        payload.quantity = payload.dispatch_qty;
        payload.unloading_qty = payload.quantity;
        payload.amount = saleGrossAmountFromData(formData);
        const grossAmount = payload.amount;
        payload.gst_percent = saleGstDetails.gstPercent;
        payload.gst_type = saleGstDetails.gstType;
        payload.cgst_percent = saleGstDetails.cgstPercent;
        payload.sgst_percent = saleGstDetails.sgstPercent;
        payload.igst_percent = saleGstDetails.igstPercent;
        payload.gst_amount = saleGstDetails.gstAmount;
        payload.taxable_amount = saleGstDetails.taxableAmount;
        payload.grand_total = saleGrandTotal;
        const claimAmount = saleEffectiveClaimAmount;
        const otherDeduction = saleEffectiveOtherDeduction;
        const cdAmount = Number(payload.cd_amount) || Number((grossAmount * (Number(formData.cd_percent) || 0) / 100).toFixed(2)) || 0;
        const adjustmentAmount = Number(formData.adjustment_amount) || 0;
        const tdsAmount = saleEffectiveTdsAmount;
        const roundOff = Number(formData.round_off) || 0;
        payload.cd_amount = cdAmount;
        payload.claim_amount = claimAmount;
        payload.other_deduction = otherDeduction;
        payload.tds_amount = tdsAmount;
        payload.total_deduction = claimAmount + otherDeduction + toNumber(formData.transport_charge) + cdAmount + adjustmentAmount + tdsAmount;
        const netAmount = grossAmount + saleGstDetails.gstAmount - claimAmount - otherDeduction - cdAmount - adjustmentAmount - tdsAmount + roundOff;
        payload.net_amount = netAmount;
        payload.net_amount_payable = netAmount;
        payload.net_receivable_amount = netAmount;
        payload.outstanding = netAmount;
        const qtyForFifo = Number(payload.unloading_qty || payload.quantity) || 0;
        payload.fifo_rate = qtyForFifo > 0 ? grossAmount / qtyForFifo : 0;
        payload.fifo_amount = grossAmount;
        payload.sale_type = formData.sale_type === "direct" ? "direct" : "warehouse";
        payload.direct_purchase_amount = payload.sale_type === "direct"
          ? Number((saleQtyFromData(formData) * toNumber(formData.direct_purchase_rate)).toFixed(2))
          : 0;
        payload.against_purchase_enabled = Boolean((payload.sale_type === "direct" || formData.against_purchase_enabled) && salePurchaseLinks.length);
        payload.against_purchase_farmer_id = payload.sale_type === "direct" ? formData.farmer_id : (formData.against_purchase_farmer_id || "");
        payload.against_purchase_links = salePurchaseLinks;
        payload.create_against_purchase = payload.sale_type === "direct" && !editId;
        payload.warehouse_id = formData.warehouse_id || "";
      }
      if (activeVoucherType === "payment") {
        const paymentMode = normalizePaymentMode(formData.payment_mode);
        const paymentAdjustmentsPayload = paymentAdjustments
          .filter((item) => toNumber(item.adjusted_amount) > 0)
          .map((item) => ({
            purchase_id: item.purchase_id,
            voucher_no: item.voucher_no || item.purchase_voucher_no || "",
            adjusted_amount: toNumber(item.adjusted_amount),
          }));
        payload.payment_mode = paymentMode;
        payload.adjustments = paymentMode === "against" ? paymentAdjustmentsPayload : [];
        payload.reference_type = getPaymentReferenceType(paymentMode);
        payload.reference_id = paymentMode === "against"
          ? paymentAdjustments
            .map((item) => item.voucher_no || item.purchase_voucher_no || item.purchase_id)
            .filter(Boolean)
            .join(", ")
          : paymentMode === "new_reference"
            ? formData.reference_id || ""
            : "";
      }
      if (activeVoucherType === "receipt") {
        payload.adjustments = receiptAdjustments
          .filter((item) => toNumber(item.adjusted_amount) > 0)
          .map((item) => ({
            sale_id: item.sale_id,
            voucher_no: item.voucher_no || item.sale_voucher_no || "",
            adjusted_amount: toNumber(item.adjusted_amount),
          }));
        payload.reference_type = "sale";
        payload.reference_id = receiptAdjustments
          .map((item) => item.voucher_no || item.sale_voucher_no || item.sale_id)
          .filter(Boolean)
          .join(", ");
      }
      
      const isEdit = editId && String(editId).trim();
      const url = isEdit ? `/api/wh-vouchers/${activeVoucherType}/${editId}` : `/api/wh-vouchers/${activeVoucherType}`;
      const requestHeaders = typeof window !== "undefined" && localStorage.getItem("token")
        ? { Authorization: `Bearer ${localStorage.getItem("token")}` }
        : {};
      const res = isEdit
        ? await API.put(url, payload, { headers: requestHeaders })
        : await API.post(url, payload, { headers: requestHeaders });

      // A saved voucher may change the values shown by a report that was
      // cached earlier in this page session. Force the next report visit to
      // fetch the updated server row.
      reportDataCacheRef.current.clear();
      
      alert(`Voucher ${isEdit ? "updated" : "saved"} successfully`);
      if (res.data?.stats) {
        setPartyOutstanding(res.data.stats);
      }
      setFormData(defaultForm());
      setPaymentAdjustments([]);
      setReceiptAdjustments([]);
      setSalePurchaseLinks([]);
      setPartyOutstanding(null);
      setShowPaymentAdjustPopup(false);
      setShowReceiptAdjustPopup(false);
      setEditId(null);
      setVoucherPage(1);
      await loadVouchers();
      if (profitLossReturnRef.current) {
        profitLossReturnRef.current = false;
        setActiveTab("reports");
        setActiveReport("profit-loss");
        await loadReport("profit-loss", reportPage, reportFilters);
        return;
      }
      if (!isEdit) fetchNextVoucherNo(activeVoucherType);

      if (activeVoucherType === "purchase") {
        const shouldShare = window.confirm("Purchase voucher saved. Do you want to send the PDF on WhatsApp?");
        if (shouldShare) {
          try {
            await sharePurchasePdfOnWhatsapp(res.data?.id || res.data?.voucher_id || res.data?.insertId || formData.voucher_no, formData.voucher_no, formData.date);
          } catch (shareErr) {
            console.error("WhatsApp share failed:", shareErr);
            alert("Voucher saved, but WhatsApp share could not be completed.");
          }
        }
        if (purchasePreviewRow) {
          const nextFilters = {
            ...reportFilters,
            farmer_id: purchasePreviewRow.farmer_id || reportFilters.farmer_id,
            warehouse_id: purchasePreviewRow.warehouse_id || reportFilters.warehouse_id,
            company_account_id:
              purchasePreviewRow.company_account_id || purchasePreviewRow.account_id || reportFilters.company_account_id,
          };
          setShowPurchasePreview(false);
          setPurchasePreviewRow(null);
          setPurchasePreviewOpenedFromLedger(false);
          setActiveTab("reports");
          if (purchasePreviewOpenedFromLedger) {
            setActiveReport("purchase-party-ledger");
            setReportPage(1);
            setReportFilters(nextFilters);
            await loadReport("purchase-party-ledger", 1, nextFilters);
          } else {
            setActiveReport("purchase");
            await loadReport("purchase", 1, nextFilters);
          }
          return;
        }
      }
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || `Failed to ${editId ? "update" : "save"} voucher`);
    } finally {
      setLoading(false);
    }
  };

  const saveVoucherRef = useRef(saveVoucher);
  saveVoucherRef.current = saveVoucher;

  useEffect(() => {
    if (activeTab !== "vouchers") return;

    const handleGlobalSaveShortcut = (event) => {
      const isSaveShortcut = (event.ctrlKey || event.metaKey) && String(event.key || "").toLowerCase() === "s";
      if (!isSaveShortcut) return;

      if (loading) return;
      event.preventDefault();
      saveVoucherRef.current();
    };

    window.addEventListener("keydown", handleGlobalSaveShortcut);
    return () => window.removeEventListener("keydown", handleGlobalSaveShortcut);
  }, [activeTab, loading]);

  const handleFormKeyDown = (event) => {
    const isSaveShortcut = (event.ctrlKey || event.metaKey) && String(event.key || "").toLowerCase() === "s";
    if (isSaveShortcut) {
      event.preventDefault();
      event.stopPropagation();
      if (!loading) {
        saveVoucher();
      }
      return;
    }

    if (event.key !== "Enter") return;

    const target = event.target;
    const isButtonTarget = target?.tagName === "BUTTON" || target?.closest("button");
    const isSubmitButton = isButtonTarget && (target?.type === "submit" || target?.closest("button[type='submit']"));

    if (isSubmitButton || isButtonTarget) {
      return;
    }

    if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    // For purchase vouchers we allow direct save from the form (preview is optional)
    await saveVoucher();
  };

  const isPurchaseVoucher = activeVoucherType === "purchase";
  const isPaymentVoucher = activeVoucherType === "payment";
  const isReceiptVoucher = activeVoucherType === "receipt";
  const isSaleVoucher = activeVoucherType === "sale";
  const activePaymentMode = normalizePaymentMode(formData.payment_mode);

  const handleDeleteVoucher = async (voucherId) => {
    if (!window.confirm("Are you sure you want to delete this voucher?")) return;
    try {
      await API.delete(`/api/wh-vouchers/${activeVoucherType}/${voucherId}`);
      alert("Voucher deleted successfully");
      loadVouchers();
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Failed to delete voucher");
    }
  };

  const handleEditVoucher = async (voucherId) => {
    const voucher = list.find((v) => String(v.id || v._id) === String(voucherId));
    if (!voucher) return;

    try {
      if (activeVoucherType === "receipt") {
        setLoading(true);
            const res = await API.get(`/api/wh-vouchers/receipt/${voucherId}`);
        const receipt = res.data;
        setFormData({ ...defaultForm(), ...receipt });
        const existingAdjustments = Array.isArray(receipt.adjustments)
          ? receipt.adjustments.map((item) => ({
              sale_id: String(item.sale_id || item.id || ""),
              voucher_no: item.voucher_no || item.sale_voucher_no || "",
              adjusted_amount: toNumber(item.adjusted_amount),
            })).filter((item) => item.sale_id && item.adjusted_amount > 0)
          : [];
        setReceiptAdjustments(existingAdjustments);
        if (receipt.company_id) {
          loadOutstanding("company", receipt.company_id, receipt.warehouse_id, null, receipt.company_account_id);
        }
      } else {
        setFormData({
          ...defaultForm(),
          ...voucher,
          due_date: voucher.due_date || voucher.unloading_date || "",
        });
        if (activeVoucherType === "sale") {
          const existingLinks = Array.isArray(voucher.against_purchase_links)
            ? voucher.against_purchase_links.map((item) => {
                const quantity = toNumber(item.quantity || item.weight || item.purchase_total_qty || item.total_qty);
                const rate = toNumber(item.rate);
                return ({
                purchase_id: String(item.purchase_id || item.id || ""),
                voucher_no: item.voucher_no || item.purchase_voucher_no || "",
                farmer_id: String(item.farmer_id || voucher.against_purchase_farmer_id || ""),
                farmer_name: item.farmer_name || "",
                date: item.date || "",
                lorry_no: item.lorry_no || "",
                consignee_name: item.consignee_name || "",
                weight: quantity,
                quantity,
                rate,
                amount: toNumber(item.amount) || Number((quantity * rate).toFixed(2)),
              }); }).filter((item) => item.purchase_id && item.quantity > 0)
            : [];
          setSalePurchaseLinks(existingLinks);
        }
        if (activeVoucherType === "payment") {
          setSelectedPaymentId(voucherId);
          setLoading(true);
          try {
            const res = await API.get(`/api/wh-vouchers/payment/${voucherId}`);
            const payment = res.data;
            const paymentMode = inferPaymentMode(payment);
            const existingAdjustments = Array.isArray(payment.adjustments)
              ? payment.adjustments.map((item) => ({
                  purchase_id: String(item.purchase_id || item.id || ""),
                  voucher_no: item.purchase_voucher_no || item.voucher_no || item.purchase_voucher_no || "",
                  adjusted_amount: toNumber(item.adjusted_amount),
                })).filter((item) => item.purchase_id && item.adjusted_amount > 0)
              : [];
            setFormData({
              ...defaultForm(),
              ...payment,
              payment_mode: paymentMode,
              reference_type: getPaymentReferenceType(paymentMode),
              reference_id: paymentMode === "new_reference" ? payment.reference_id || "" : "",
            });
            setPaymentAdjustments(paymentMode === "against" ? existingAdjustments : []);
            if (payment.company_account_id) {
              try {
                // Edit mode must use the same account + warehouse + exclude-current-payment
                // lookup as the normal Pending Farmer selector. This prevents the old
                // filter-options request from selecting the wrong farmer/balance.
                await loadPaymentFarmers(
                  payment.company_account_id,
                  payment.warehouse_id || "",
                  voucherId
                );
              } catch (farmerErr) {
                console.error("Failed to load payment farmers for edit:", farmerErr);
                setAccountFarmers([]);
                setPaymentWarehouses([]);
              }
            }
            // Ensure farmer appears in account-specific farmer list so dropdown shows it
            if (payment.company_account_id && payment.farmer_id) {
              const fid = String(payment.farmer_id || "");
              const loadedFarmers = await loadPaymentFarmers(
                payment.company_account_id,
                payment.warehouse_id || "",
                voucherId
              ).catch(() => []);
              const existsInAccount = (loadedFarmers || []).some((f) => String(f.id || f._id) === fid);
              if (!existsInAccount) {
                const farmerFromAll = (farmers || []).find((f) => String(f.id || f._id) === fid);
                if (farmerFromAll) {
                  setAccountFarmers((prev) => (Array.isArray(prev) ? [...prev, farmerFromAll] : [farmerFromAll]));
                } else {
                  setAccountFarmers((prev) => (Array.isArray(prev) ? [...prev, { id: fid, name: String(payment.farmer_name || "Unknown farmer").trim() }] : [{ id: fid, name: String(payment.farmer_name || "Unknown farmer").trim() }]));
                }
              }
            }

            if (payment.farmer_id) {
              await loadOutstanding("farmer", payment.farmer_id, payment.warehouse_id, voucherId, payment.company_account_id);
              if (paymentMode === "against") {
                setShowPaymentAdjustPopup(true);
              }
            }
          } catch (err) {
            console.error(err);
            alert(err?.response?.data?.error || "Failed to load payment voucher for edit");
            setLoading(false);
            return;
          } finally {
            setLoading(false);
          }
        }
      }
      setEditId(voucherId);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Failed to load voucher for edit");
    } finally {
      setLoading(false);
    }
  };

  const handleEditPurchaseReport = (voucher) => {
    const voucherId = voucher?.purchase_id || voucher?.id || voucher?._id;
    if (!voucherId) return;
    setActiveTab("vouchers");
    setActiveVoucherType("purchase");
    setPurchasePreviewRow(voucher || null);
    setShowPurchasePreview(false);
    const nextForm = { ...defaultForm(), ...voucher };
    setFormData(nextForm);
    setPurchaseBaseline({
      less_bags_weight: nextForm.less_bags_weight || "",
      moisture: nextForm.moisture || "",
      dunki: nextForm.dunki || "",
      fungus: nextForm.fungus || "",
      discolour: nextForm.discolour || "",
      others: nextForm.others || "",
      bags_claim: nextForm.bags_claim || "",
      labour: nextForm.labour || "",
      transport_charge: nextForm.transport_charge || "",
      round_off: nextForm.round_off || "",
    });
    setEditId(voucherId);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleGeneratePDF = async (voucherId) => {
    try {
      const response = await API.get(`/api/wh-vouchers/${activeVoucherType}/${voucherId}/pdf`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `${activeVoucherType === "sale" ? "Sale" : "Purchase"}-Voucher-${voucherId}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (err) {
      console.error(err);
      alert("Failed to generate PDF");
    }
  };

  const getPaymentVoucherDetails = async (item) => {
    const id = getRecordId(item);
    if (!id) return item || {};
    try {
      const response = await API.get(`/api/wh-vouchers/payment/${id}`);
      return { ...(item || {}), ...(response.data || {}) };
    } catch (err) {
      console.error("Failed to load payment voucher details:", err);
      return item || {};
    }
  };

  const getPurchaseDeductionDetailsForPdf = (purchase = {}) => {
    const claim = toNumber(purchase.claim_amount || purchase.bags_claim);
    const rows = [
      ["TDS", toNumber(purchase.tds_amount)],
      ["Cash Discount", toNumber(purchase.cd_amount)],
      ["Claim", claim],
      ["Labour", toNumber(purchase.labour)],
      ["Freight / Transport", toNumber(purchase.transport_charge)],
      ["Other Deduction", toNumber(purchase.other_deduction)],
      ["Adjustment", toNumber(purchase.adjustment_amount)],
    ];
    return rows.filter(([, value]) => value > 0).map(([label, amount]) => ({ label, amount }));
  };

  const buildPaymentVoucherPdf = (row) => {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 12;
    const width = pageWidth - margin * 2;
    const amount = toNumber(row.amount);
    const adjustments = Array.isArray(row.adjustments) ? row.adjustments : [];
    const farmerName = row.farmer_name || row.party_name || getFarmerName(row) || "-";
    const accountName = row.company_account_name || row.account_name || getAccountName(row) || "-";
    const warehouseName = row.warehouse_name || getWarehouseName(row) || "-";
    const paymentDate = formatLedgerDate(row.date);
    const adjustedTotal = adjustments.reduce((sum, a) => sum + toNumber(a?.adjusted_amount), 0);
    const onAccount = Math.max(amount - adjustedTotal, 0);

    const amountWords = (value) => {
      const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
      const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
      const under100 = n => n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? ` ${ones[n % 10]}` : "");
      const under1000 = n => n < 100 ? under100(n) : `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${under100(n % 100)}` : ""}`;
      let n = Math.floor(Math.abs(toNumber(value)));
      if (!n) return "Zero Rupees Only";
      const parts = [];
      const crore = Math.floor(n / 10000000); n %= 10000000;
      const lakh = Math.floor(n / 100000); n %= 100000;
      const thousand = Math.floor(n / 1000); n %= 1000;
      if (crore) parts.push(`${under1000(crore)} Crore`);
      if (lakh) parts.push(`${under100(lakh)} Lakh`);
      if (thousand) parts.push(`${under100(thousand)} Thousand`);
      if (n) parts.push(under1000(n));
      return `${parts.join(" ")} Rupees Only`;
    };

    const header = () => {
      doc.setFillColor(8, 96, 88);
      doc.rect(0, 0, pageWidth, 30, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(17);
      doc.text("PAYMENT VOUCHER", margin, 13);
      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.text("Warehouse Trading • Payment Against Purchase Bill", margin, 21);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.text(`Voucher No: ${row.voucher_no || "-"}`, pageWidth - margin, 12, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.text(`Payment Date: ${paymentDate}`, pageWidth - margin, 20, { align: "right" });
    };

    const title = (text, y) => {
      doc.setFillColor(8, 96, 88);
      doc.roundedRect(margin, y, width, 8, 2, 2, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.text(text, margin + 5, y + 5.5);
      return y + 11;
    };

    const pageBreak = (y, needed) => {
      if (y + needed > pageHeight - 16) { doc.addPage(); header(); return 38; }
      return y;
    };

    header();
    let y = 39;
    y = title("PARTY & PAYMENT DETAILS", y);
    autoTable(doc, {
      startY: y, margin: { left: margin, right: margin }, theme: "grid",
      styles: { fontSize: 8.2, cellPadding: 2.4, lineColor: [210, 222, 230], textColor: [30, 45, 58] },
      columnStyles: { 0: { cellWidth: 43, fontStyle: "bold", fillColor: [238, 247, 248] } },
      body: [["Farmer Name", farmerName], ["Company / Account", accountName], ["Warehouse", warehouseName], ["Payment Mode", titleCase(String(row.payment_mode || row.reference_type || "On Account").replace(/_/g, "-"))], ["Reference", row.reference_id || row.reference_type || "-"], ["Narration", row.description || "-"]]
    });
    y = (doc.lastAutoTable?.finalY || y) + 7;

    let purchases = adjustments.filter(a => a?.purchase_details).map(a => ({ ...a.purchase_details, adjusted_amount: a.adjusted_amount, balance_after_adjustment: a.balance_after_adjustment }));
    if (!purchases.length && row.purchase_details) purchases = Array.isArray(row.purchase_details) ? row.purchase_details : [row.purchase_details];
    if (!purchases.length && row.purchase_bill_details) purchases = Array.isArray(row.purchase_bill_details) ? row.purchase_bill_details : [row.purchase_bill_details];

    if (purchases.length) {
      purchases.forEach((purchase, idx) => {
        y = pageBreak(y, 80);
        y = title(`PURCHASE DETAILS${purchases.length > 1 ? ` • BILL ${idx + 1}` : ""}`, y);
        const qty = toNumber(purchase.total_qty ?? purchase.total_quantity ?? purchase.net_weight ?? purchase.quantity);
        const rate = toNumber(purchase.rate);
        const gross = toNumber(purchase.gross_amount_calculated ?? purchase.gross_amount ?? purchase.amount ?? qty * rate);
        const deductions = [
          ["Claim", toNumber(purchase.claim_amount || purchase.bags_claim)],
          ["Labour", toNumber(purchase.labour)],
          ["Freight / Transport", toNumber(purchase.transport_charge)],
          ["Cash Discount (CD)", toNumber(purchase.cd_amount)],
          ["TDS", toNumber(purchase.tds_amount)],
          ["Other Deduction", toNumber(purchase.other_deduction)],
          ["Adjustment", toNumber(purchase.adjustment_amount)]
        ];
        const deductionTotal = toNumber(purchase.total_deduction_calculated ?? purchase.total_deduction ?? deductions.reduce((s, d) => s + d[1], 0));
        const net = toNumber(purchase.net_payable_calculated ?? purchase.net_amount_payable ?? (gross - deductionTotal + toNumber(purchase.round_off)));
        const paid = toNumber(purchase.adjusted_amount ?? 0);
        const balance = Math.max(toNumber(purchase.balance_after_adjustment ?? (net - paid)), 0);
        const lorry = purchase.lorry_no || purchase.lorry_number || purchase.vehicle_no || "-";
        const pdate = formatLedgerDate(purchase.date || purchase.bill_date || purchase.purchase_date);

        autoTable(doc, {
          startY: y, margin: { left: margin, right: margin }, theme: "grid",
          styles: { fontSize: 8.1, cellPadding: 2.3, lineColor: [205, 220, 226] },
          headStyles: { fillColor: [226, 244, 242], textColor: [8, 75, 70], fontStyle: "bold" },
          columnStyles: { 0: { cellWidth: 42, fontStyle: "bold" }, 1: { cellWidth: width - 42 } },
          head: [["Purchase Particular", "Details"]],
          body: [["Purchase Voucher", purchase.voucher_no || purchase.bill_no || "-"], ["Lorry No", lorry], ["Purchase Date", pdate], ["Product", purchase.product_name || purchase.product || purchase.item_name || "-"], ["Net Quantity", `${formatDecimal4(qty)} ${purchase.unit || purchase.qty_unit || ""}`.trim()], ["Rate", `Rs. ${formatMoney(rate)}`], ["Gross Amount", `Rs. ${formatMoney(gross)}`]]
        });
        y = (doc.lastAutoTable?.finalY || y) + 4;

        y = pageBreak(y, 72);
        doc.setTextColor(8, 75, 70); doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text("DEDUCTION DETAILS", margin, y); y += 3;
        autoTable(doc, {
          startY: y, margin: { left: margin, right: margin }, theme: "grid",
          styles: { fontSize: 7.8, cellPadding: 2.1, lineColor: [215, 225, 230] },
          headStyles: { fillColor: [8, 96, 88], textColor: [255, 255, 255], fontStyle: "bold" },
          columnStyles: { 0: { cellWidth: 10, halign: "center" }, 2: { halign: "right" } },
          head: [["Sl", "Deduction Particular", "Amount (Rs.)"]],
          body: [...deductions.map((d, i) => [i + 1, d[0], formatMoney(d[1])]), ["", "TOTAL DEDUCTION", formatMoney(deductionTotal)]]
        });
        y = (doc.lastAutoTable?.finalY || y) + 4;

        y = pageBreak(y, 45);
        autoTable(doc, {
          startY: y, margin: { left: margin, right: margin }, theme: "grid",
          styles: { fontSize: 8.5, cellPadding: 2.7, lineColor: [190, 215, 214] },
          columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
          body: [["Gross Amount", `Rs. ${formatMoney(gross)}`], ["Total Deduction", `Rs. ${formatMoney(deductionTotal)}`], ["Round Off", `Rs. ${formatMoney(purchase.round_off)}`], ["NET PAYABLE", `Rs. ${formatMoney(net)}`]]
        });
        y = (doc.lastAutoTable?.finalY || y) + 4;

        y = pageBreak(y, 32);
        autoTable(doc, {
          startY: y, margin: { left: margin, right: margin }, theme: "grid",
          styles: { fontSize: 8.5, cellPadding: 2.7, lineColor: [205, 220, 226] },
          headStyles: { fillColor: [232, 247, 246], textColor: [8, 75, 70], fontStyle: "bold" },
          columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
          head: [["PAYMENT DETAILS", "Amount (Rs.)"]],
          body: [["Payment Date", paymentDate], ["Payment Amount", `Rs. ${formatMoney(paid || amount)}`], ["Balance After Payment", `Rs. ${formatMoney(balance)}`]]
        });
        y = (doc.lastAutoTable?.finalY || y) + 7;
      });
    } else {
      y = pageBreak(y, 45); y = title("PURCHASE DETAILS", y);
      autoTable(doc, { startY: y, margin: { left: margin, right: margin }, theme: "grid", styles: { fontSize: 8.3, cellPadding: 2.7 }, body: [["Purchase Bill", row.reference_id || "No purchase bill linked"], ["Payment Date", paymentDate], ["Payment Amount", `Rs. ${formatMoney(amount)}`], ["Balance", `Rs. ${formatMoney(onAccount)}`]] });
      y = (doc.lastAutoTable?.finalY || y) + 7;
    }

    y = pageBreak(y, 42);
    doc.setFillColor(236, 250, 248); doc.setDrawColor(90, 190, 180); doc.roundedRect(margin, y, width, 30, 4, 4, "FD");
    doc.setTextColor(8, 75, 70); doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text("FINAL PAYMENT", margin + 6, y + 8);
    doc.setFontSize(16); doc.text(`Rs. ${formatMoney(amount)}`, pageWidth - margin - 6, y + 9, { align: "right" });
    doc.setFontSize(8.3); doc.setFont("helvetica", "normal"); doc.text(`Payment Date: ${paymentDate}`, margin + 6, y + 16); doc.text(`Balance: Rs. ${formatMoney(onAccount)}`, margin + 6, y + 23);
    doc.setFont("helvetica", "bold"); doc.text("Amount in Words", pageWidth / 2 + 10, y + 16);
    doc.setFont("helvetica", "normal"); doc.text(doc.splitTextToSize(amountWords(amount), 76), pageWidth / 2 + 10, y + 21);
    y += 38;
    y = pageBreak(y, 20);
    doc.setDrawColor(230, 178, 46); doc.setLineWidth(0.7); doc.line(margin + 25, y, pageWidth - margin - 25, y);
    doc.setTextColor(8, 96, 88); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text("THANK YOU", pageWidth / 2, y + 8, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(90, 105, 115); doc.text("Thank you for your continued trust and support.", pageWidth / 2, y + 14, { align: "center" });
    doc.text("Computer generated payment voucher", margin, pageHeight - 7); doc.text(`Voucher ${row.voucher_no || "-"}`, pageWidth - margin, pageHeight - 7, { align: "right" });
    return doc;
  };
  const handlePaymentReportPDF = async (item) => {
    try {
      const id = getRecordId(item);
      if (!id) throw new Error("Payment voucher ID is missing");
      // Generate the PDF on the backend. This avoids blocking/crashing the browser
      // renderer when a voucher contains large purchase/deduction details.
      const response = await API.get(`/api/wh-vouchers/payment/${id}/pdf`, { responseType: "blob" });
      const blob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: "application/pdf" });
      const fileName = `Payment-Voucher-${item.voucher_no || id}.pdf`;
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error("Failed to generate payment voucher PDF:", err);
      alert("Failed to generate payment voucher PDF");
    }
  };

  const sharePaymentPdfOnWhatsapp = async (item) => {
    try {
      const id = getRecordId(item);
      if (!id) throw new Error("Payment voucher ID is missing");
      const [detailResponse, pdfResponse] = await Promise.all([
        API.get(`/api/wh-vouchers/payment/${id}`),
        API.get(`/api/wh-vouchers/payment/${id}/pdf`, { responseType: "blob" }),
      ]);
      const row = { ...(item || {}), ...(detailResponse.data || {}) };
      const blob = pdfResponse.data instanceof Blob ? pdfResponse.data : new Blob([pdfResponse.data], { type: "application/pdf" });
      const fileName = `Payment-Voucher-${row.voucher_no || id}.pdf`;
      const file = new File([blob], fileName, { type: "application/pdf" });
      const adjustments = Array.isArray(row.adjustments) ? row.adjustments : [];
      const adjusted = adjustments.reduce((sum, entry) => sum + toNumber(entry.adjusted_amount), 0);
      const balance = Math.max(toNumber(row.amount) - adjusted, 0);
      const billLines = adjustments.map((entry) => {
        const purchase = entry.purchase_details || {};
        return `${entry.voucher_no || purchase.voucher_no || "Bill"}: Qty ${formatDecimal4(purchase.total_qty ?? purchase.net_weight ?? purchase.quantity ?? 0)} | Net Rs.${formatMoney(purchase.net_payable_calculated ?? purchase.net_amount_payable ?? purchase.amount ?? 0)} | Paid Rs.${formatMoney(entry.adjusted_amount)} | Balance Rs.${formatMoney(entry.balance_after_adjustment ?? 0)}`;
      });
      const message = [
        "PAYMENT VOUCHER",
        `Farmer: ${row.farmer_name || row.party_name || "-"}`,
        `Voucher No: ${row.voucher_no || "-"}`,
        `Date: ${formatLedgerDate(row.date)}`,
        `Total Payment: Rs.${formatMoney(row.amount)}`,
        `Adjusted Against Bills: Rs.${formatMoney(adjusted)}`,
        `Balance / On Account: Rs.${formatMoney(balance)}`,
        billLines.length ? "Purchase Bills:" : "",
        ...billLines,
        "Detailed PDF is attached.",
      ].filter(Boolean).join("\n");

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: "Payment Voucher", text: message, files: [file] });
        return;
      }

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      window.open(buildWhatsappShareUrl(message + "\nPlease attach the downloaded PDF in WhatsApp."), "_blank", "noopener,noreferrer");
    } catch (err) {
      if (err?.name === "AbortError") return;
      console.error("Failed to prepare payment voucher for WhatsApp:", err);
      alert("Failed to prepare payment voucher for WhatsApp");
    }
  };

  const handlePurchaseReportPDF = async (voucherId) => {
    try {
      const response = await API.get(`/api/wh-vouchers/purchase/${voucherId}/pdf`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Purchase-Memo-${voucherId}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (err) {
      console.error(err);
      alert("Failed to generate PDF");
    }
  };

  const handleDownloadPurchasePdfFromPreview = async () => {
    const voucherId = purchasePreviewRow?.purchase_id || purchasePreviewRow?.id || purchasePreviewRow?._id;
    if (!voucherId) return;
    await handlePurchaseReportPDF(voucherId);
  };

  const showPurchaseReportPreview = async (voucher, fromLedger = false) => {
    const recordId = getRecordId(voucher);
    const baseRow = voucher || null;
    setPurchasePreviewRow(baseRow);
    setPurchasePreviewOpenedFromLedger(fromLedger);
    setShowPurchasePreview(true);

    if (!recordId) {
      setPurchasePreviewLoading(false);
      return;
    }

    const cacheKey = String(recordId);
    const cached = purchasePreviewCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.time < 5 * 60 * 1000) {
      setPurchasePreviewRow(cached.data);
      setPurchasePreviewLoading(false);
      return;
    }

    const inFlight = purchasePreviewInFlightRef.current.get(cacheKey);
    if (inFlight) {
      setPurchasePreviewLoading(true);
      try {
        const data = await inFlight;
        if (data) setPurchasePreviewRow(data);
      } finally {
        setPurchasePreviewLoading(false);
      }
      return;
    }

    setPurchasePreviewLoading(true);
    const request = API.get(`/api/wh-vouchers/purchase/${recordId}`)
      .then((res) => {
        if (res?.data) {
          purchasePreviewCacheRef.current.set(cacheKey, {
            time: Date.now(),
            data: res.data,
          });
          return res.data;
        }
        return null;
      })
      .finally(() => {
        purchasePreviewInFlightRef.current.delete(cacheKey);
      });

    purchasePreviewInFlightRef.current.set(cacheKey, request);

    try {
      const data = await request;
      if (data) setPurchasePreviewRow(data);
    } catch (err) {
      console.error("Failed to load full purchase voucher preview:", err);
      setPurchasePreviewRow(baseRow);
    } finally {
      setPurchasePreviewLoading(false);
    }
  };

  const showSaleReportPreview = (voucher) => {
    setSelectedSaleReportRow(voucher);
    setSalePreviewRow(voucher);
    setSalePreviewSummary(null);
    setShowSalePreview(true);
  };

  const resetPurchaseDeductions = () => {
    setFormData((prev) => ({
      ...prev,
      ...purchaseAutoFillDefaults,
    }));
  };

  const capturePurchaseDeductionsAsDefault = () => {
    setPurchaseBaseline({
      less_bags_weight: formData.less_bags_weight || "",
      moisture: formData.moisture || "",
      dunki: formData.dunki || "",
      fungus: formData.fungus || "",
      discolour: formData.discolour || "",
      others: formData.others || "",
      bags_claim: formData.bags_claim || "",
      labour: formData.labour || "",
      transport_charge: formData.transport_charge || "",
      round_off: formData.round_off || "",
    });
  };

  const getPurchasePreviewData = () => ({
    voucherNo: formData.voucher_no || "-",
    date: formatLedgerDate(formData.date),
    party: selectedFarmer?.name || "-",
    warehouse: selectedWarehouse?.name || "-",
    account: getAccountName({ company_account_id: formData.company_account_id }),
    product: getProductName({ product_id: formData.product_id }),
    packet: formatDecimal4(formData.packet),
    grossWeight: formatDecimal4(formData.gross_weight),
    tareWeight: formatDecimal4(formData.tare_weight),
    newWeight: formatDecimal4(safePurchaseNewWeight),
    netQty: formatDecimal4(safePurchaseNetWeight),
    rate: formatMoney(formData.rate),
    grossAmount: formatMoney(purchaseGrossAmount),
    totalDeduction: formatMoney(purchaseTotalDeduction),
    netPayable: formatMoney(purchaseNetPayable),
  });

  const getPurchasePreviewDataForRow = (row) => {
    const newWeight = Math.max(toNumber(row?.gross_weight) - toNumber(row?.tare_weight), 0);
    const netQty = toNumber(row?.total_qty || row?.total_quantity || row?.net_weight || row?.quantity || 0);
    const grossAmount = toNumber(row?.gross_amount || row?.amount || 0);
    const totalDeduction =
      toNumber(row?.total_deduction) ||
      toNumber(row?.less_bags_weight) +
        toNumber(row?.moisture) +
        toNumber(row?.dunki) +
        toNumber(row?.fungus) +
        toNumber(row?.discolour) +
        toNumber(row?.others) +
        toNumber(row?.bags_claim) +
        toNumber(row?.labour);

    return {
      voucherNo: row?.voucher_no || "-",
      date: formatLedgerDate(row?.date),
      party: row?.farmer_name || getFarmerName(row) || "-",
      warehouse: getWarehouseName(row),
      account: getAccountName(row),
      product: getProductName(row),
      packet: formatDecimal4(row?.packet),
      grossWeight: formatDecimal4(row?.gross_weight),
      tareWeight: formatDecimal4(row?.tare_weight),
      newWeight: formatDecimal4(row?.new_weight || newWeight),
      netQty: formatDecimal4(netQty),
      rate: formatMoney(row?.rate),
      grossAmount: formatMoney(grossAmount || netQty * toNumber(row?.rate)),
      totalDeduction: formatMoney(totalDeduction),
      netPayable: formatMoney(row?.net_amount_payable || row?.total_amount || row?.amount || grossAmount - totalDeduction),
      lessBagsWeight: formatMoney(row?.less_bags_weight),
      moisture: formatMoney(row?.moisture),
      dunki: formatMoney(row?.dunki),
      fungus: formatMoney(row?.fungus),
      discolour: formatMoney(row?.discolour),
      others: formatMoney(row?.others),
      transportCharge: formatMoney(row?.transport_charge),
      bagsClaim: formatMoney(row?.bags_claim),
      labour: formatMoney(row?.labour),
    };
  };

  const getSalePreviewDataForRow = (row) => {
    const grossAmount = toNumber(row?.amount || row?.gross_amount || 0);
    const saleQty = toNumber(row?.quantity || row?.unloading_qty || row?.total_quantity || 0);
    const grossWeight = toNumber(row?.gross_weight || row?.dispatch_qty || saleQty || 0);
    const netQty = toNumber(row?.unloading_qty || row?.quantity || row?.total_quantity || saleQty || 0);
    const claimAmount = toNumber(row?.claim_amount || 0);
    const shortageAmount = toNumber(row?.shortage_amount || 0);
    const otherDeduction = toNumber(row?.other_deduction || 0);
    const cdAmount = toNumber(row?.cd_amount || 0);
    const adjustmentAmount = toNumber(row?.adjustment_amount || 0);
    const tdsAmount = toNumber(row?.tds_amount || 0);
    const roundOff = toNumber(row?.round_off || 0);
    const totalDeduction = toNumber(row?.total_deduction || (claimAmount + otherDeduction + cdAmount + adjustmentAmount + tdsAmount - roundOff));
    const netPayable = toNumber(row?.net_amount_payable || row?.net_receivable_amount || row?.outstanding || grossAmount - totalDeduction + roundOff);
    const purchaseLinks = Array.isArray(row?.against_purchase_links) ? row.against_purchase_links : [];
    const directPurchaseAmount = toNumber(row?.direct_purchase_amount || purchaseLinks.reduce((sum, item) => sum + toNumber(item.amount || 0), 0));
    const directPurchaseRate = toNumber(row?.direct_purchase_rate || purchaseLinks[0]?.rate || 0);
    const directPurchaseQty = toNumber(row?.total_qty || row?.total_quantity || row?.quantity || purchaseLinks.reduce((sum, item) => sum + toNumber(item.quantity || 0), 0));

    return {
      voucherNo: row?.voucher_no || "-",
      date: formatLedgerDate(row?.date),
      unloadingDate: formatLedgerDate(row?.unloading_date || row?.date),
      saleType: titleCase(row?.sale_type || "direct"),
      party: getBuyerName(row) || row?.party_name || row?.company_name || "-",
      farmer: row?.farmer_name || getFarmerName(row) || "-",
      location: row?.location_name || selectedLocationName || getWarehouseName(row) || "-",
      warehouse: getWarehouseName(row) || "-",
      product: getProductName(row) || "-",
      account: getAccountName(row) || row?.company_account_name || "-",
      lorryNo: row?.lorry_no || row?.reference_id || "-",
      consignee: row?.consignee_name || selectedConsignee?.name || "-",
      quantity: formatDecimal4(saleQty),
      grossWeight: formatDecimal4(grossWeight),
      rate: formatMoney(row?.rate || 0),
      grossAmount: formatMoney(grossAmount),
      claimAmount: formatMoney(claimAmount),
      shortageAmount: formatMoney(shortageAmount),
      otherDeduction: formatMoney(otherDeduction),
      cdAmount: formatMoney(cdAmount),
      adjustmentAmount: formatMoney(adjustmentAmount),
      tdsAmount: formatMoney(tdsAmount),
      roundOff: formatMoney(roundOff),
      totalDeduction: formatMoney(totalDeduction),
      netPayable: formatMoney(netPayable),
      netReceivable: formatMoney(row?.net_receivable_amount || netPayable),
      directPurchaseQty: formatDecimal4(directPurchaseQty),
      directPurchaseRate: formatMoney(directPurchaseRate),
      directPurchaseAmount: formatMoney(directPurchaseAmount),
      paymentDetails: Array.isArray(row?.payment_details) ? row.payment_details : [],
      journalDetails: Array.isArray(row?.journal_details) ? row.journal_details : [],
      purchaseLinks,
      profitLoss: formatMoney(netPayable - directPurchaseAmount),
      profitLossLabel: netPayable - directPurchaseAmount >= 0 ? "Net Profit" : "Net Loss",
    };
  };

  useEffect(() => {
    const loadSalePreviewSummary = async () => {
      if (!showSalePreview || !salePreviewRow) return;
      const saleId = salePreviewRow.id || salePreviewRow._id;
      if (!saleId) {
        setSalePreviewSummary(salePreviewRow);
        return;
      }
      setSalePreviewLoading(true);
      try {
        const response = await API.get(`/api/wh-vouchers/sale/${saleId}/summary`);
        setSalePreviewSummary(response.data || salePreviewRow);
      } catch (err) {
        setSalePreviewSummary(salePreviewRow);
      } finally {
        setSalePreviewLoading(false);
      }
    };
    loadSalePreviewSummary();
  }, [showSalePreview, salePreviewRow]);

  const downloadSaleImportTemplate = async () => {
    try {
      const response = await API.get("/api/wh-vouchers/sale/import-template", {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "sale_voucher_import_format.xlsx");
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Failed to download sale format");
    }
  };

  const handleSaleExcelImport = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith(".xlsx") && !fileName.endsWith(".xls")) {
      alert("Please select an Excel file (.xlsx or .xls)");
      return;
    }
    const uploadForm = new FormData();
    uploadForm.append("file", file);
    setImportingSale(true);
    try {
      const refreshedFarmers = await refreshFarmerMaster();
      if (!Array.isArray(refreshedFarmers)) {
        throw new Error("Could not refresh Farmer Master. Please retry the Sale Excel import.");
      }
      const res = await API.post("/api/wh-vouchers/sale/import-preview-xlsx", uploadForm, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const preview = Array.isArray(res.data?.preview) ? res.data.preview : [];
      const errors = Array.isArray(res.data?.errors) ? res.data.errors : [];
      setSaleImportReview({
        total: Number(res.data?.total || preview.length + errors.length),
        // Sale Type is parsed from the Excel column and preselected in Preview.
        preview: preview.map((item) => ({ ...item, sale_type: item.sale_type || item.data?.sale_type || "" })),
        errors,
        options: res.data?.options || {},
      });
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Sale Excel preview failed");
    } finally {
      setImportingSale(false);
    }
  };

  const handleSaleImportTypeChange = (rowNo, saleType) => {
    setSaleImportReview((current) => {
      if (!current) return current;
      return {
        ...current,
        preview: current.preview.map((item) =>
          item.row === rowNo ? { ...item, sale_type: saleType } : item
        ),
      };
    });
  };

  const handleSaleImportEmployeeChange = (rowNo, employeeId) => {
    setSaleImportReview((current) => {
      if (!current) return current;
      const employeeOptions = Array.isArray(current.options?.employees) ? current.options.employees : [];
      const employee = employeeOptions.find((item) => String(item.id) === String(employeeId || ""));
      const locationOptions = Array.isArray(employee?.location_options) ? employee.location_options : [];
      const autoLocation = locationOptions.length === 1 ? locationOptions[0] : null;
      return {
        ...current,
        preview: current.preview.map((item) => item.row === rowNo
          ? {
              ...item,
              data: {
                ...(item.data || {}),
                employee_id: employee ? String(employee.id) : "",
                location_id: autoLocation ? String(autoLocation.id) : "",
              },
              display: {
                ...(item.display || {}),
                employee_name: employee?.name || "",
                location_name: autoLocation?.name || "",
                location_options: locationOptions,
              },
            }
          : item),
      };
    });
  };

  const handleSaleImportFieldChange = (rowNo, field, value) => {
    setSaleImportReview((current) => {
      if (!current) return current;
      return {
        ...current,
        preview: current.preview.map((item) => {
          if (item.row !== rowNo) return item;
          const nextData = { ...(item.data || {}), [field]: value };
          const nextDisplay = { ...(item.display || {}) };
          if (field === "location_id") {
            const selected = (Array.isArray(nextDisplay.location_options) ? nextDisplay.location_options : [])
              .find((option) => String(option.id) === String(value || ""));
            nextDisplay.location_name = selected?.name || "";
          }
          return { ...item, data: nextData, display: nextDisplay };
        }),
      };
    });
  };

  const handleConfirmSaleExcelImport = async () => {
    const preview = Array.isArray(saleImportReview?.preview) ? saleImportReview.preview : [];
    if (!preview.length) return;
    if (preview.some((item) => !["warehouse", "direct"].includes(item.sale_type))) {
      alert("Please select Sale Type for every valid bill before Final Save.");
      return;
    }
    if (preview.some((item) => !item.data?.employee_id || !item.data?.company_account_id || !item.data?.product_id || !item.data?.location_id)) {
      alert("Please select Employee and the Employee-assigned Location, Company Account and Product for every bill before Final Save.");
      return;
    }
    if (preview.some((item) => item.sale_type === "direct" && (!item.data?.farmer_id || !(Number(item.data?.direct_purchase_rate) > 0)))) {
      alert("For Direct Loading, select Farmer (Direct) and enter Direct Purchase Rate for every such bill. The original Tally Consignee will remain unchanged.");
      return;
    }

    setFinalizingSaleImport(true);
    try {
      const res = await API.post("/api/wh-vouchers/sale/import-confirm", {
        rows: preview.map((item) => ({
          row: item.row,
          data: { ...item.data, sale_type: item.sale_type },
        })),
      });
      const imported = Number(res.data?.imported || 0);
      const failed = Number(res.data?.failed || 0);
      const errors = Array.isArray(res.data?.errors) ? res.data.errors : [];
      const savedRowNumbers = new Set((Array.isArray(res.data?.rows) ? res.data.rows : []).map((item) => Number(item.row)));

      if (imported === 0) {
        setSaleImportReview((current) => current ? {
          ...current,
          saveErrors: errors.length ? errors : [{ row: "-", error: res.data?.message || "The server did not save any Sale Voucher." }],
          saveMessage: res.data?.message || "No Sale Voucher was saved. Check the reasons below.",
        } : current);
        alert(`IMPORT FAILED — No Sale Voucher was saved.\nFailed: ${failed || errors.length}\nPlease check the row-wise errors shown in the import window.`);
        return;
      }

      if (failed > 0) {
        // Remove only rows confirmed as saved so retrying cannot create duplicates.
        setSaleImportReview((current) => current ? {
          ...current,
          preview: current.preview.filter((item) => !savedRowNumbers.has(Number(item.row))),
          saveErrors: errors,
          saveMessage: `${imported} bill(s) saved; ${failed} bill(s) failed. Correct the failed rows and retry only those rows.`,
        } : current);
        alert(`PARTIAL IMPORT\nSaved: ${imported}\nFailed: ${failed}\nFailed row reasons are displayed in the import window.`);
      } else {
        setSaleImportReview(null);
        alert(`IMPORT SUCCESSFUL\nSaved: ${imported} Sale Voucher(s).`);
      }

      setActiveVoucherType("sale");
      await loadVouchers();
      if (activeTab === "reports") await loadReport();
      fetchNextVoucherNo("sale");
    } catch (err) {
      console.error("Sale Excel import save failed:", err?.response?.data || err);
      const responseData = err?.response?.data || {};
      const errors = Array.isArray(responseData.errors) ? responseData.errors : [];
      setSaleImportReview((current) => current ? {
        ...current,
        saveErrors: errors.length ? errors : [{ row: "-", error: responseData.error || responseData.message || err?.message || "Sale import save failed. Check the server response." }],
        saveMessage: responseData.message || responseData.error || "No Sale Voucher was saved. Check the reasons below.",
      } : current);
      alert(`${responseData.message || responseData.error || "Sale import save failed."}\nNo success will be shown unless the server confirms saved vouchers. Please check the row-wise errors in the import window.`);
    } finally {
      setFinalizingSaleImport(false);
    }
  };

  const downloadPurchaseImportTemplate = async () => {
    try {
      const response = await API.get("/api/wh-vouchers/purchase/import-template", {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "purchase_voucher_import_format.xlsx");
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Failed to download import format");
    }
  };

  const handlePurchaseExcelImport = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith(".xlsx") && !fileName.endsWith(".xls")) {
      alert("Please select an Excel file (.xlsx or .xls)");
      return;
    }
    const uploadForm = new FormData();
    uploadForm.append("file", file);
    setImportingPurchase(true);
    try {
      const res = await API.post("/api/wh-vouchers/purchase/import-xlsx", uploadForm, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const imported = Number(res.data?.imported || 0);
      const failed = Number(res.data?.failed || 0);
      const errors = Array.isArray(res.data?.errors) ? res.data.errors : [];
      const errorText = errors
        .slice(0, 8)
        .map((item) => `Row ${item.row}: ${item.error}`)
        .join("\n");
      alert(`Purchase import complete.\nImported: ${imported}\nFailed: ${failed}${errorText ? `\n\n${errorText}` : ""}`);
      setActiveVoucherType("purchase");
      await loadVouchers();
      if (activeTab === "reports") await loadReport();
      fetchNextVoucherNo("purchase");
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Purchase import failed");
    } finally {
      setImportingPurchase(false);
    }
  };

  const downloadPaymentImportTemplate = async () => {
    try {
      const response = await API.get("/api/wh-vouchers/payment/import-template", {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "payment_voucher_import_format.xlsx");
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Failed to download payment format");
    }
  };

  const handlePaymentExcelImport = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith(".xlsx") && !fileName.endsWith(".xls")) {
      alert("Please select an Excel file (.xlsx or .xls)");
      return;
    }
    const uploadForm = new FormData();
    uploadForm.append("file", file);
    setImportingPayment(true);
    try {
      const res = await API.post("/api/wh-vouchers/payment/import-xlsx", uploadForm, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const imported = Number(res.data?.imported || 0);
      const failed = Number(res.data?.failed || 0);
      const errors = Array.isArray(res.data?.errors) ? res.data.errors : [];
      const errorText = errors
        .slice(0, 8)
        .map((item) => `Row ${item.row}: ${item.error}`)
        .join("\n");
      alert(`Payment import complete.\nImported: ${imported}\nFailed: ${failed}${errorText ? `\n\n${errorText}` : ""}`);
      setActiveVoucherType("payment");
      await loadVouchers();
      if (activeTab === "reports") await loadReport();
      fetchNextVoucherNo("payment");
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Payment import failed");
    } finally {
      setImportingPayment(false);
    }
  };

  const downloadReceiptImportTemplate = async () => {
    try {
      const response = await API.get("/api/wh-vouchers/receipt/import-template", {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "receipt_voucher_import_format.xlsx");
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Failed to download receipt format");
    }
  };

  const handleReceiptExcelImport = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith(".xlsx") && !fileName.endsWith(".xls")) {
      alert("Please select an Excel file (.xlsx or .xls)");
      return;
    }
    const uploadForm = new FormData();
    uploadForm.append("file", file);
    setImportingReceipt(true);
    try {
      const res = await API.post("/api/wh-vouchers/receipt/import-xlsx", uploadForm, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const imported = Number(res.data?.imported || 0);
      const failed = Number(res.data?.failed || 0);
      const errors = Array.isArray(res.data?.errors) ? res.data.errors : [];
      const errorText = errors
        .slice(0, 8)
        .map((item) => `Row ${item.row}: ${item.error}`)
        .join("\n");
      alert(`Receipt import complete.\nImported: ${imported}\nFailed: ${failed}${errorText ? `\n\n${errorText}` : ""}`);
      setActiveVoucherType("receipt");
      await loadVouchers();
      if (activeTab === "reports") await loadReport();
      fetchNextVoucherNo("receipt");
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Receipt import failed");
    } finally {
      setImportingReceipt(false);
    }
  };

  const openPaymentAdjustmentPopup = async () => {
    if (activeVoucherType !== "payment") return;
    if (toNumber(formData.amount) <= 0) {
      alert("Please enter amount first");
      return;
    }
    if (!formData.farmer_id) {
      alert("Please select farmer");
      return;
    }
    const outstandingMatchesSelection =
      partyOutstanding &&
      String(partyOutstanding?.party_id || partyOutstanding?.farmer_id || partyOutstanding?.id || "") === String(formData.farmer_id) &&
      String(partyOutstanding?.warehouse_id || "") === String(formData.warehouse_id || "") &&
      String(partyOutstanding?.company_account_id || "") === String(formData.company_account_id || "") &&
      String(partyOutstanding?.exclude_payment_id || "") === String(editId || "") &&
      Array.isArray(partyOutstanding?.purchases);
    if (!outstandingMatchesSelection) {
      await loadOutstanding("farmer", formData.farmer_id, formData.warehouse_id, editId, formData.company_account_id);
    }
    setShowPaymentAdjustPopup(true);
  };

  const openReceiptAdjustmentPopup = async () => {
    if (activeVoucherType !== "receipt") return;
    if (toNumber(formData.amount) <= 0) {
      alert("Please enter amount first");
      return;
    }
    if (!formData.company_id) {
      alert("Please select company");
      return;
    }
    await loadOutstanding("company", formData.company_id, formData.warehouse_id, null, formData.company_account_id);
    setShowReceiptAdjustPopup(true);
  };

  const selectSaleVoucherForPass = (voucherId) => {
    const voucher = salePassBillRows.find((item) => String(item.id || item._id) === String(voucherId)) ||
      list.find((item) => String(item.id || item._id) === String(voucherId));
    if (!voucher) return;

    const billDate = voucher.bill_date || voucher.date || "";
    const loadingDate = voucher.date || billDate || "";
    const existingUnloadingDate = voucher.unloading_date || "";
    const existingDueDays = voucher.due_days !== undefined && voucher.due_days !== null && String(voucher.due_days).trim() !== ""
      ? toNumber(voucher.due_days)
      : "";
    const rawDueDate = voucher.due_date || "";
    const computedDueDate = existingUnloadingDate && existingDueDays > 0
      ? (() => {
          const parsed = new Date(`${existingUnloadingDate}T00:00:00Z`);
          if (Number.isNaN(parsed.getTime())) return rawDueDate;
          parsed.setUTCDate(parsed.getUTCDate() + existingDueDays);
          return parsed.toISOString().slice(0, 10);
        })()
      : rawDueDate;
    const derivedDueDays = existingDueDays !== "" ? existingDueDays : (computedDueDate && existingUnloadingDate ? diffDays(existingUnloadingDate, computedDueDate) : "");

    const selectedDispatchQty = saleDispatchQtyFromData(voucher);
    const selectedAmount = (voucher.amount !== undefined && voucher.amount !== null && String(voucher.amount).trim() !== "")
      ? voucher.amount
      : (voucher.total_amount !== undefined && voucher.total_amount !== null && String(voucher.total_amount).trim() !== "")
        ? voucher.total_amount
        : saleGrossAmountFromData(voucher).toFixed(2);
    const cdPercent = voucher.cd_percent || "";
    const cdAmount = voucher.cd_amount !== undefined && voucher.cd_amount !== null && String(voucher.cd_amount).trim() !== ""
      ? voucher.cd_amount
      : cdPercent
        ? Number((Number(selectedAmount) * toNumber(cdPercent) / 100).toFixed(2))
        : "";

    setFormData({
      ...defaultForm(),
      ...voucher,
      date: loadingDate,
      bill_date: billDate,
      voucher_no: voucher.voucher_no || voucher.bill_no || "",
      bill_no: voucher.bill_no || voucher.voucher_no || "",
      journey_token: voucher.journey_token || "",
      buyer_id: voucher.buyer_id || voucher.company_id || "",
      company_id: voucher.company_id || voucher.buyer_id || "",
      lorry_no: voucher.lorry_no || voucher.reference_id || "",
      dispatch_qty: formatDecimal4(selectedDispatchQty),
      amount: selectedAmount,
      unloading_qty: voucher.unloading_qty !== undefined && voucher.unloading_qty !== null ? voucher.unloading_qty : "",
      unloading_date: existingUnloadingDate || "",
      due_days: derivedDueDays,
      due_date: computedDueDate || "",
      moisture: voucher.moisture || "",
      dunki: voucher.dunki || "",
      fungus: voucher.fungus || "",
      discolour: voucher.discolour || "",
      others: voucher.others || "",
      // F2 stores shortage and claim as separate values. Never copy one into
      // the other when reopening a passed Sale bill.
      claim_amount: voucher.claim_amount !== undefined && voucher.claim_amount !== null && String(voucher.claim_amount).trim() !== ""
        ? voucher.claim_amount
        : "",
      additional_amount: voucher.additional_amount !== undefined && voucher.additional_amount !== null ? voucher.additional_amount : "",
      other_deduction: voucher.other_deduction !== undefined && voucher.other_deduction !== null && String(voucher.other_deduction).trim() !== ""
        ? voucher.other_deduction
        : "",
      cd_percent: cdPercent,
      cd_amount: cdAmount,
      tds_amount: voucher.tds_amount !== undefined && voucher.tds_amount !== null && String(voucher.tds_amount).trim() !== "" ? voucher.tds_amount : "",
      transport_charge: voucher.transport_charge !== undefined && voucher.transport_charge !== null && String(voucher.transport_charge).trim() !== "" ? voucher.transport_charge : "",
      journey_note: voucher.journey_note || voucher.description || "",
    });
    setEditId(voucher.id || voucher._id);
  };

  const applyJourneyTemplate = (templateId) => {
    setJourneyTemplateId(templateId);
    const template = selectedSalePassJourneyRows.find((row) => String(row.id || row._id) === String(templateId));
    if (!template) return;

    setFormData((prev) => ({
      ...prev,
      buyer_id: template.buyer_id || template.company_id || prev.buyer_id || prev.company_id || "",
      company_id: template.company_id || template.buyer_id || prev.company_id || prev.buyer_id || "",
      consignee_id: template.consignee_id || prev.consignee_id || "",
      lorry_no: template.lorry_no || template.reference_id || prev.lorry_no || "",
      rate: template.rate || prev.rate || "",
      dispatch_qty: formatDecimal4(toNumber(template.dispatch_qty || template.quantity || template.total_quantity || template.unloading_qty || saleDispatchQty)),
      unloading_qty: template.unloading_qty || "",
    }));
  };

  const saveSaleVoucherPass = async () => {
    if (!editId) {
      alert("Please select sale bill");
      return;
    }
    if (!formData.unloading_date) {
      alert("Please enter unloading date");
      return;
    }
    if (saleUnloadingQty <= 0) {
      alert("Please enter unloading weight");
      return;
    }

    const manualClaimEntered = String(formData.claim_amount ?? "").trim() !== "";
    const manualOtherDeductionEntered = String(formData.other_deduction ?? "").trim() !== "";
    const manualTdsEntered = String(formData.tds_amount ?? "").trim() !== "";
    const manualAdjustmentEntered = String(formData.adjustment_amount ?? "").trim() !== "";
    const manualTransportEntered = String(formData.transport_charge ?? "").trim() !== "";
    const manualRoundOffEntered = String(formData.round_off ?? "").trim() !== "";
    // Every deduction supports both modes: if the field is left blank, use the
    // calculated automatic value; if Admin enters a value (including 0), use
    // that manual value and persist it.
    const finalClaimAmount = manualClaimEntered ? toNumber(formData.claim_amount) : 0;
    const finalAdditionalAmount = toNumber(formData.additional_amount);
    const finalOtherDeduction = manualOtherDeductionEntered ? toNumber(formData.other_deduction) : saleQualityDeduction;
    const finalTdsAmount = manualTdsEntered ? toNumber(formData.tds_amount) : 0;
    const finalTransportCharge = manualTransportEntered ? toNumber(formData.transport_charge) : saleTransportCharge;
    const finalAdjustmentAmount = manualAdjustmentEntered ? toNumber(formData.adjustment_amount) : 0;
    const finalRoundOff = manualRoundOffEntered ? toNumber(formData.round_off) : 0;
    const finalCdAmount = Number((saleBillAmountFromData(formData) * toNumber(formData.cd_percent) / 100).toFixed(2));
    const unloadingDate = formData.unloading_date || "";
    const dueDays = formData.due_days !== undefined && formData.due_days !== null && String(formData.due_days).trim() !== "" ? toNumber(formData.due_days) : "";
    const dueDate = formData.due_date || (unloadingDate && dueDays !== "" ? (() => {
      const parsed = new Date(`${unloadingDate}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime())) return "";
      parsed.setUTCDate(parsed.getUTCDate() + toNumber(dueDays));
      return parsed.toISOString().slice(0, 10);
    })() : "");
    const payload = {
      ...formData,
      deduction_only: true,
      voucher_no: formData.voucher_no || null,
      date: formData.date || null,
      bill_no: formData.bill_no || formData.voucher_no || null,
      bill_date: formData.bill_date || formData.date || null,
      journey_token: formData.journey_token || buildJourneyToken(),
      unloading_date: unloadingDate,
      due_days: dueDays,
      due_date: dueDate,
      unloading_qty: saleUnloadingQty,
      shortage_quantity: saleShortageQty,
      shortage_amount: saleShortageAmount,
      claim_amount: finalClaimAmount,
      additional_amount: finalAdditionalAmount,
      other_deduction: finalOtherDeduction,
      transport_charge: finalTransportCharge,
      cd_amount: finalCdAmount,
      total_deduction: saleShortageAmount + finalClaimAmount + finalOtherDeduction + finalTransportCharge + finalCdAmount + finalAdjustmentAmount + finalTdsAmount,
      adjustment_amount: finalAdjustmentAmount,
      tds_amount: finalTdsAmount,
      round_off: finalRoundOff,
      reject_qty: toNumber(formData.reject_qty),
      amount: saleBillAmountFromData(formData),
      gst_percent: saleGstDetails.gstPercent,
      gst_type: saleGstDetails.gstType,
      cgst_percent: saleGstDetails.cgstPercent,
      sgst_percent: saleGstDetails.sgstPercent,
      igst_percent: saleGstDetails.igstPercent,
      gst_amount: saleGstDetails.gstAmount,
      taxable_amount: saleGstDetails.taxableAmount,
      grand_total: saleGrandTotal,
    };

    setLoading(true);
    try {
      await API.put(`/api/wh-vouchers/sale/${editId}`, payload);
      alert("Sale voucher pass saved successfully");
      const nextVoucherNo = await API
        .get(`/api/wh-vouchers/next-voucher-no`, { params: { type: "sale" } })
        .then((res) => res.data?.voucher_no || "")
        .catch(() => "");
      setShowSaleDeductionModal(false);
      setFormData({
        ...defaultForm(),
        warehouse_id: formData.warehouse_id || "",
        company_account_id: "",
        employee_id: formData.employee_id || "",
        location_id: formData.location_id || "",
        lorry_no: formData.lorry_no || "",
        journey_token: formData.journey_token || buildJourneyToken(),
        bill_no: nextVoucherNo || "",
        voucher_no: nextVoucherNo || "",
        bill_date: new Date().toISOString().slice(0, 10),
        date: new Date().toISOString().slice(0, 10),
      // Passing another consignee adds unloading to the same loading bill;
      // do not prefill the remaining weight as a new warehouse sale issue.
      dispatch_qty: "",
      add_qty: "",
      unloading_qty: "",
        company_id: "",
        buyer_id: "",
        consignee_id: "",
        product_id: "",
        rate: "",
        unloading_date: "",
        due_days: "",
        due_date: "",
      });
      setEditId(null);
      await loadVouchers();
      if (activeTab === "reports") await loadReport();
      fetchNextVoucherNo(activeVoucherType);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Failed to save sale voucher pass");
    } finally {
      setLoading(false);
    }
  };

  const saveSaleVoucherPassAndNew = async () => {
    if (!editId) {
      alert("Please select sale bill");
      return;
    }
    if (!formData.unloading_date) {
      alert("Please enter unloading date");
      return;
    }
    if (saleUnloadingQty <= 0) {
      alert("Please enter unloading weight");
      return;
    }

    const manualClaimEntered = String(formData.claim_amount ?? "").trim() !== "";
    const manualOtherDeductionEntered = String(formData.other_deduction ?? "").trim() !== "";
    const manualTdsEntered = String(formData.tds_amount ?? "").trim() !== "";
    const finalClaimAmount = manualClaimEntered ? toNumber(formData.claim_amount) : 0;
    const finalAdditionalAmount = toNumber(formData.additional_amount);
    const finalOtherDeduction = manualOtherDeductionEntered ? toNumber(formData.other_deduction) : saleQualityDeduction;
    const finalTdsAmount = manualTdsEntered ? toNumber(formData.tds_amount) : 0;
    const finalCdAmount = Number((saleBillAmountFromData(formData) * toNumber(formData.cd_percent) / 100).toFixed(2));
    const unloadingDate = formData.unloading_date || "";
    const dueDays = formData.due_days !== undefined && formData.due_days !== null && String(formData.due_days).trim() !== "" ? toNumber(formData.due_days) : "";
    const dueDate = formData.due_date || (unloadingDate && dueDays !== "" ? (() => {
      const parsed = new Date(`${unloadingDate}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime())) return "";
      parsed.setUTCDate(parsed.getUTCDate() + toNumber(dueDays));
      return parsed.toISOString().slice(0, 10);
    })() : "");
    const payload = {
      ...formData,
      deduction_only: true,
      voucher_no: formData.voucher_no || null,
      date: formData.date || null,
      bill_no: formData.bill_no || formData.voucher_no || null,
      bill_date: formData.bill_date || formData.date || null,
      journey_token: formData.journey_token || buildJourneyToken(),
      unloading_date: unloadingDate,
      due_days: dueDays,
      due_date: dueDate,
      unloading_qty: saleUnloadingQty,
      shortage_quantity: saleShortageQty,
      shortage_amount: saleShortageAmount,
      claim_amount: finalClaimAmount,
      additional_amount: finalAdditionalAmount,
      other_deduction: finalOtherDeduction,
      transport_charge: saleTransportCharge,
      cd_amount: finalCdAmount,
      total_deduction: saleShortageAmount + finalClaimAmount + finalOtherDeduction + saleTransportCharge + finalCdAmount + toNumber(formData.adjustment_amount) + finalTdsAmount,
      tds_amount: finalTdsAmount,
      reject_qty: toNumber(formData.reject_qty),
      amount: saleBillAmountFromData(formData),
      gst_percent: saleGstDetails.gstPercent,
      gst_type: saleGstDetails.gstType,
      cgst_percent: saleGstDetails.cgstPercent,
      sgst_percent: saleGstDetails.sgstPercent,
      igst_percent: saleGstDetails.igstPercent,
      gst_amount: saleGstDetails.gstAmount,
      taxable_amount: saleGstDetails.taxableAmount,
      grand_total: saleGrandTotal,
    };

    setLoading(true);
    try {
      await API.put(`/api/wh-vouchers/sale/${editId}`, payload);
      alert("Sale voucher pass saved successfully");
      const remainingQtyAfterSave = Math.max(saleDispatchQty - saleUnloadingQty, 0);
      const addQty = Math.max(toNumber(formData.add_qty), 0);
      const nextDispatchQty = Math.max(remainingQtyAfterSave + addQty, 0);
      const nextRate = toNumber(formData.rate);
      const nextAmount = Number((nextDispatchQty * nextRate).toFixed(2));
      const nextVoucherNo = await API
        .get(`/api/wh-vouchers/next-voucher-no`, { params: { type: "sale" } })
        .then((res) => res.data?.voucher_no || "")
        .catch(() => "");

      if (nextDispatchQty <= 0) {
        alert("Sale voucher pass saved successfully. No remaining quantity left to create the next bill.");
        setShowSaleDeductionModal(false);
        setEditId(null);
        setFormData(defaultForm());
        await loadVouchers();
        if (activeTab === "reports") await loadReport();
        fetchNextVoucherNo(activeVoucherType);
        return;
      }

      const nextPayload = {
        ...formData,
        voucher_no: nextVoucherNo || "",
        bill_no: nextVoucherNo || "",
        bill_date: new Date().toISOString().slice(0, 10),
        date: new Date().toISOString().slice(0, 10),
        unloading_date: "",
        due_days: "",
        due_date: "",
        unloading_qty: "",
        shortage_quantity: "",
        shortage_amount: "",
        claim_amount: "",
        other_deduction: "",
        cd_percent: "",
        cd_amount: "",
        adjustment_amount: "",
        tds_amount: "",
        round_off: "",
        add_qty: "",
        dispatch_qty: formatDecimal4(nextDispatchQty),
        quantity: formatDecimal4(nextDispatchQty),
        rate: formData.rate || "",
        amount: nextAmount,
        buyer_id: formData.buyer_id || formData.company_id || "",
        company_id: formData.company_id || formData.buyer_id || "",
        consignee_id: formData.consignee_id || "",
        buyer_name: formData.buyer_name || "",
        consignee_name: formData.consignee_name || "",
        company_account_id: formData.company_account_id || "",
        product_id: formData.product_id || "",
        warehouse_id: formData.warehouse_id || "",
        location_id: formData.location_id || "",
        employee_id: formData.employee_id || "",
        lorry_no: formData.lorry_no || "",
        journey_token: formData.journey_token || buildJourneyToken(),
      };
      const createRes = await API.post("/api/wh-vouchers/sale", nextPayload);
      setFormData((prev) => ({
        ...nextPayload,
        warehouse_id: prev.warehouse_id || "",
        company_account_id: prev.company_account_id || "",
        employee_id: prev.employee_id || "",
        location_id: prev.location_id || "",
        lorry_no: selectedSalePassBill?.lorry_no || prev.lorry_no || "",
        journey_token: prev.journey_token || buildJourneyToken(),
        bill_no: nextVoucherNo || "",
        voucher_no: nextVoucherNo || "",
        bill_date: new Date().toISOString().slice(0, 10),
        date: new Date().toISOString().slice(0, 10),
        dispatch_qty: nextDispatchQty > 0 ? nextDispatchQty.toFixed(4) : "",
        quantity: nextDispatchQty > 0 ? nextDispatchQty.toFixed(4) : "",
        add_qty: "",
        rate: formData.rate || "",
        amount: nextAmount,
        unloading_qty: "",
        company_id: formData.company_id || formData.buyer_id || "",
        buyer_id: formData.buyer_id || formData.company_id || "",
        consignee_id: formData.consignee_id || "",
        unloading_date: "",
        due_days: "",
        due_date: "",
      }));
      setEditId(createRes.data?.id || createRes.data?._id || editId);
      await loadVouchers();
      if (activeTab === "reports") await loadReport();
      fetchNextVoucherNo(activeVoucherType);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || "Failed to save sale voucher pass");
    } finally {
      setLoading(false);
    }
  };

  const setPaymentAdjustmentAmount = (purchase, value) => {
    const purchaseId = String(purchase.id || purchase._id);
    const amount = Math.max(0, toNumber(value));
    const pending = toNumber(purchase.pending_amount ?? purchase.net_amount_payable ?? purchase.amount);
    const safeAmount = Math.min(amount, pending);
    setPaymentAdjustments((prev) => {
      const others = prev.filter((item) => String(item.purchase_id) !== purchaseId);
      if (safeAmount <= 0) return others;
      return [
        ...others,
        {
          purchase_id: purchaseId,
          voucher_no: purchase.voucher_no,
          adjusted_amount: safeAmount,
        },
      ];
    });
  };

  const autoFillPaymentAdjustments = (selectedRow = null) => {
    const selectedPurchase = selectedRow?.row || selectedRow || null;

    // When a bill is selected, Auto Adjust applies the payment amount
    // only to that bill. Otherwise keep the existing FIFO-style auto adjust.
    if (selectedPurchase) {
      setPaymentAdjustmentAmount(selectedPurchase, formData.amount);
      return;
    }

    let remaining = toNumber(formData.amount);
    const next = [];
    (partyOutstanding?.purchases || [])
      .filter((row) => toNumber(row.pending_amount) > 0)
      .forEach((row) => {
        if (remaining <= 0) return;
        const adjusted = Math.min(remaining, toNumber(row.pending_amount));
        if (adjusted > 0) {
          next.push({
            purchase_id: String(row.id || row._id),
            voucher_no: row.voucher_no,
            adjusted_amount: adjusted,
          });
          remaining -= adjusted;
        }
      });
    setPaymentAdjustments(next);
  };

  const selectedAdjustmentFor = (purchaseId) =>
    paymentAdjustments.find((item) => String(item.purchase_id) === String(purchaseId))?.adjusted_amount || "";

  const selectPaymentBill = (row, key) => {
    const purchaseId = String(row?.id || row?._id || row?.purchase_id || key || "");
    setSelectedPaymentBillId(purchaseId);
    return purchaseId;
  };

  const handlePaymentBillEnter = (row) => {
    if (!row) return;
    selectPaymentBill(row);
    setPaymentAdjustmentAmount(row, formData.amount);
  };

  const setReceiptAdjustmentAmount = (sale, value) => {
    const saleId = String(sale.id || sale._id);
    const amount = Math.max(0, toNumber(value));
    const pending = toNumber(sale.pending_amount ?? sale.amount);
    const safeAmount = Math.min(amount, pending);
    setReceiptAdjustments((prev) => {
      const others = prev.filter((item) => String(item.sale_id) !== saleId);
      if (safeAmount <= 0) return others;
      return [
        ...others,
        {
          sale_id: saleId,
          voucher_no: sale.voucher_no,
          adjusted_amount: safeAmount,
        },
      ];
    });
  };

  const autoFillReceiptAdjustments = () => {
    let remaining = toNumber(formData.amount);
    const next = [];
    (partyOutstanding?.sales || [])
      .filter((row) => toNumber(row.pending_amount) > 0)
      .forEach((row) => {
        if (remaining <= 0) return;
        const adjusted = Math.min(remaining, toNumber(row.pending_amount));
        if (adjusted > 0) {
          next.push({
            sale_id: String(row.id || row._id),
            voucher_no: row.voucher_no,
            adjusted_amount: adjusted,
          });
          remaining -= adjusted;
        }
      });
    setReceiptAdjustments(next);
  };

  const selectedAdjustmentForReceipt = (saleId) =>
    receiptAdjustments.find((item) => String(item.sale_id) === String(saleId))?.adjusted_amount || "";

  const renderAccountSelect = (style = inp) => (
    <select name="company_account_id" value={formData.company_account_id} onChange={handleChange} style={style}>
      <option value="">Select Account</option>
      {companyAccounts.map((account) => (
        <option key={account.id || account._id} value={account.id || account._id}>
          {account.account_name || account.name}
        </option>
      ))}
    </select>
  );

  const getAccountName = (item) => {
    const accountId = String(item.company_account_id || item.account_id || item.companyAccountId || "");
    const account = companyAccounts.find((account) => String(account.id || account._id) === accountId);
    return account?.account_name || account?.name || item.company_account_name || item.account_name || item.account || "-";
  };

  const getCompanyName = (item) =>
    item?.company_name ||
    companies.find((c) => String(c.id || c._id) === String(item?.company_id))?.name ||
    "-";

  const buildSaleFollowupBuyerStatementPdf = async () => {
    const selectedBuyerId = String(reportFilters.sale_buyer_id || "").trim();
    if (!selectedBuyerId) throw new Error("Please select a Buyer first");

    const allBuyerRows = (Array.isArray(reportData) ? reportData : [])
      .filter((row) => row && row.row_type !== "closing")
      .filter((row) => {
        const rowBuyerId = String(row.buyer_id || row.company_id || "").trim();
        return rowBuyerId === selectedBuyerId;
      })
      .filter((row) => {
        // PDF must contain exactly the data currently selected on the Sale Follow-up page.
        if (saleFollowupFilter === "all") return true;
        return String(row.followup_status || "pending").toLowerCase() === String(saleFollowupFilter).toLowerCase();
      });

    if (!allBuyerRows.length) {
      throw new Error("Selected Buyer has no data in the current Sale Follow-up filter.");
    }

    const pendingRows = allBuyerRows.filter((row) => {
      const balance = Number(row.balance ?? row.bill_balance ?? row.outstanding ?? 0) || 0;
      return balance > 0.0001;
    });

    // The table follows the selected filter. For Payment Pending/All this is the
    // outstanding list; for Payment Done/Unloading Pending it is the filtered data itself.
    const statementRows = allBuyerRows;

    const first = pendingRows[0] || allBuyerRows[0] || {};
    const buyerName = String(
      first.party_name ||
      first.buyer_name ||
      first.company_name ||
      saleReportBuyers.find((buyer) => String(buyer.id || buyer._id) === selectedBuyerId)?.name ||
      "Buyer"
    ).trim();
    const accountName = String(first.company_account_name || getAccountName(first) || "").trim();
    const email = String(
      first.contact_email ||
      first.buyer_email ||
      first.consignee_email ||
      ""
    ).trim();
    const mobile = String(
      first.contact_mobile ||
      first.buyer_mobile ||
      first.consignee_mobile ||
      ""
    ).replace(/\D/g, "");

    const totalOutstanding = allBuyerRows.reduce((sum, row) => {
      const balance = Number(row.balance ?? row.bill_balance ?? row.outstanding ?? 0) || 0;
      return sum + Math.max(0, balance);
    }, 0);

    const totalBills = allBuyerRows.length;
    const today = formatLedgerDate(new Date().toISOString().slice(0, 10));

    // Summary values are based on the selected Buyer's complete follow-up data,
    // while the detailed table below continues to show only outstanding bills.
    const totalAmount = statementRows.reduce((sum, row) => {
      const amount = Number(
        row?.gross_receivable ??
        row?.net_receivable_amount ??
        row?.net_amount_payable ??
        row?.net_amount ??
        row?.amount ??
        row?.total_amount ??
        0
      ) || 0;
      return sum + Math.max(0, amount);
    }, 0);

    const paymentReceived = statementRows.reduce((sum, row) => {
      const paid = Number(
        row?.receipt_adjusted_amount ??
        row?.paid_amount ??
        row?.payment_received ??
        0
      ) || 0;
      return sum + Math.max(0, paid);
    }, 0);

    const paymentDue = statementRows.reduce((sum, row) => {
      const balance = Number(row.balance ?? row.bill_balance ?? row.outstanding ?? 0) || 0;
      return sum + Math.max(0, balance);
    }, 0);

    const unloadingPendingRows = statementRows.filter((row) =>
      String(row?.followup_status || "").toLowerCase() === "unloading_pending"
    );
    const unloadingPendingAmount = unloadingPendingRows.reduce((sum, row) => {
      const amount = Number(
        row?.gross_receivable ??
        row?.net_receivable_amount ??
        row?.net_amount_payable ??
        row?.net_amount ??
        row?.amount ??
        row?.total_amount ??
        0
      ) || 0;
      return sum + Math.max(0, amount);
    }, 0);

    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 8;
    const contentWidth = pageWidth - margin * 2;

    // Full-width professional header. Date is kept on its own line immediately
    // below the header so it is always aligned and easy to read.
    doc.setFillColor(8, 75, 70);
    doc.rect(0, 0, pageWidth, 18, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text("PAYMENT FOLLOW-UP STATEMENT", margin, 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text("WAREHOUSE TRADING", pageWidth - margin, 8, { align: "right" });
    doc.text(`Date: ${today}`, pageWidth - margin, 13, { align: "right" });
    doc.setDrawColor(15, 118, 110);
    doc.setLineWidth(0.7);
    doc.line(margin, 20, pageWidth - margin, 20);

    let y = 25;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentWidth, 28, 3, 3, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text("BUYER", margin + 6, y + 7);
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(buyerName.slice(0, 70), margin + 6, y + 13);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text("COMPANY ACCOUNT", pageWidth / 2 - 25, y + 7);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text((accountName || "-").slice(0, 55), pageWidth / 2 - 25, y + 13);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text("TOTAL OUTSTANDING", pageWidth - margin - 6, y + 7, { align: "right" });
    doc.setFontSize(15);
    doc.setTextColor(185, 28, 28);
    doc.text(`Rs.${formatMoney(totalOutstanding)}`, pageWidth - margin - 6, y + 15, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`${totalBills} pending bill${totalBills === 1 ? "" : "s"}`, pageWidth - margin - 6, y + 22, { align: "right" });

    y += 32;

    // Clear summary strip: Total Amount, Payment Received, Payment Due,
    // and Unloading Pending. No "Payment Request Draft" section is included.
    const summaryGap = 4;
    const summaryWidth = (contentWidth - summaryGap * 3) / 4;
    const summaryItems = [
      ["TOTAL AMOUNT", totalAmount, "#0f172a"],
      ["PAYMENT RECEIVED", paymentReceived, "#047857"],
      ["PAYMENT DUE", paymentDue, "#b45309"],
      ["UNLOADING PENDING", unloadingPendingAmount, "#7c3aed"],
    ];

    summaryItems.forEach(([label, value, _unused], index) => {
      const x = margin + index * (summaryWidth + summaryGap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, y, summaryWidth, 17, 2.5, 2.5, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.setTextColor(71, 85, 105);
      doc.text(label, x + 4, y + 6);
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(`Rs.${formatMoney(value)}`, x + 4, y + 13);
    });

    y += 23;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(8, 75, 70);
    doc.text(`OUTSTANDING BILLS (${totalBills})`, margin, y);
    y += 4;

    const bodyRows = statementRows.map((row) => {
      const balance = Number(row.balance ?? row.bill_balance ?? row.outstanding ?? 0) || 0;
      const amount = Number(row.amount ?? row.sale_amount ?? row.total_amount ?? 0) || 0;
      const overdueDays = Number(row.overdue_days ?? row.days_overdue ?? 0) || 0;
      return [
        formatLedgerDate(row.date || row.unloading_date || ""),
        row.voucher_no || row.bill_no || "-",
        row.product_name || getProductName(row) || "-",
        formatDecimal4(row.quantity ?? row.unloading_qty ?? 0),
        formatMoney(row.rate || 0),
        `Rs.${formatMoney(amount)}`,
        formatLedgerDate(row.due_date || ""),
        overdueDays > 0 ? String(Math.floor(overdueDays)) : "0",
        `Rs.${formatMoney(balance)}`,
      ];
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      tableWidth: contentWidth,
      theme: "grid",
      head: [["Bill Date", "Voucher No", "Product", "Qty", "Rate", "Bill Amount", "Due Date", "Overdue Days", "Outstanding"]],
      body: bodyRows,
      styles: {
        font: "helvetica",
        fontSize: 7.0,
        cellPadding: 1.8,
        overflow: "linebreak",
        valign: "middle",
        textColor: [15, 23, 42],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [8, 75, 70],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 7.0,
        halign: "center",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 24 },
        1: { cellWidth: 40 },
        2: { cellWidth: 36 },
        3: { cellWidth: 18, halign: "right" },
        4: { cellWidth: 28, halign: "right" },
        5: { cellWidth: 42, halign: "right" },
        6: { cellWidth: 25 },
        7: { cellWidth: 24, halign: "center" },
        8: { cellWidth: 40, halign: "right", fontStyle: "bold" },
      },
      didParseCell: (hook) => {
        if (hook.section === "body" && hook.column.index === 7) {
          const days = Number(hook.cell.raw || 0) || 0;
          if (days > 0) {
            hook.cell.styles.textColor = [185, 28, 28];
            hook.cell.styles.fontStyle = "bold";
          }
        }
      },
    });

    y = (doc.lastAutoTable?.finalY || y) + 8;
    if (y > pageHeight - 24) {
      doc.addPage();
      y = 16;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text("CONTACT", margin, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(`Email: ${email || "Not available"}`, margin + 24, y);
    doc.text(`Mobile: ${mobile || "Not available"}`, margin + 96, y);

    // Keep the complete payment follow-up message at the bottom of the statement.
    // The requested heading is retained; all message lines remain below it.
    const bottomMessage = saleFollowupFilter === "payment_done"
      ? "Payment received against the selected Sale Follow-up entries."
      : saleFollowupFilter === "unloading_pending"
        ? "Unloading is pending against the selected Sale Follow-up entries."
        : saleFollowupFilter === "pending"
          ? "Payment is pending against the selected Sale Follow-up entries."
          : "Sale Follow-up statement for the selected Buyer.";

    const draftBoxX = margin;
    const draftBoxW = contentWidth;
    const draftBoxH = 32;
    const draftBoxY = pageHeight - 42;
    doc.setFillColor(240, 253, 250);
    doc.setDrawColor(153, 246, 228);
    doc.roundedRect(draftBoxX, draftBoxY, draftBoxW, draftBoxH, 2.5, 2.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(8, 75, 70);
    doc.text("PAYMENT REQUEST DRAFT", draftBoxX + 5, draftBoxY + 7);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    doc.text(`Dear ${buyerName},`, draftBoxX + 5, draftBoxY + 12);
    doc.text(
      `As per our accounts, an amount of Rs.${formatMoney(totalOutstanding)} is outstanding against your pending sale bills.`,
      draftBoxX + 5,
      draftBoxY + 17
    );
    doc.text(
      "Kindly arrange the payment at the earliest against the bills mentioned below.",
      draftBoxX + 5,
      draftBoxY + 21
    );
    doc.text(bottomMessage, draftBoxX + 5, draftBoxY + 25);
    doc.text(
      "This is a system-generated payment follow-up statement.",
      draftBoxX + 5,
      draftBoxY + 29
    );

    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("Computer generated statement", margin, pageHeight - 6);
    doc.text(`Total Outstanding: Rs.${formatMoney(totalOutstanding)}`, pageWidth - margin, pageHeight - 6, { align: "right" });

    const safeBuyer = buyerName.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "") || "Buyer";
    const fileName = `Payment-Followup-${safeBuyer}.pdf`;
    const message = `Payment follow-up statement for ${buyerName}. Total Outstanding: Rs.${formatMoney(totalOutstanding)}.`;
    return { doc, fileName, email, mobile, buyerName, totalOutstanding, message };
  };

  const handleSaleFollowupBuyerPdf = async (shareMode = "download") => {
    try {
      setSaleFollowupBuyerPdfLoading(true);
      const { doc, fileName, email, mobile, buyerName, totalOutstanding, message } = await buildSaleFollowupBuyerStatementPdf();
      const blob = doc.output("blob");
      const file = new File([blob], fileName, { type: "application/pdf" });
      const subject = `Payment Follow-up - ${buyerName}`;
      const fullMessage = `${message}\n\nTotal Outstanding: Rs.${formatMoney(totalOutstanding)}`;

      if (shareMode === "mail" || shareMode === "whatsapp") {
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
          const canShareFile = typeof navigator.canShare === "function"
            ? navigator.canShare({ files: [file] })
            : false;
          if (canShareFile) {
            await navigator.share({
              title: subject,
              text: fullMessage,
              files: [file],
            });
            return;
          }
        }
      }

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1500);

      if (shareMode === "mail") {
        if (!email) {
          alert("PDF downloaded, but Buyer email is not available.");
          return;
        }
        window.location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${fullMessage}\n\nPDF file: ${fileName}`)}`;
        alert("PDF downloaded. This browser cannot attach files directly to email; attach the downloaded PDF in the mail window.");
      } else if (shareMode === "whatsapp") {
        if (!mobile) {
          alert("PDF downloaded, but Buyer mobile number is not available.");
          return;
        }
        window.open(`https://wa.me/${mobile.length === 10 ? `91${mobile}` : mobile}?text=${encodeURIComponent(`${fullMessage}\n\nPDF file: ${fileName}`)}`, "_blank", "noopener,noreferrer");
        alert("PDF downloaded. This browser cannot attach files directly to WhatsApp; attach the downloaded PDF in WhatsApp.");
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
      console.error("Sale follow-up buyer statement failed:", err);
      alert(err?.message || "Unable to prepare Buyer payment statement PDF.");
    } finally {
      setSaleFollowupBuyerPdfLoading(false);
    }
  };

  const getWarehouseProfitLossFigures = (row) => {
    const warehouseId = String(row?.warehouse_id || row?.id || "");
    const sumForWarehouse = (rows) => (Array.isArray(rows) ? rows : [])
      .filter((entry) => String(entry.warehouse_id || "") === warehouseId)
      .reduce((sum, entry) => sum + toNumber(entry.amount), 0);
    // The warehouse P/L endpoint is the source of truth for the Staff Expense
    // column (including Cash Book employee payments). The overhead detail
    // endpoint remains a fallback for older API responses.
    const expenses = row?.staff_expense !== undefined && row?.staff_expense !== null
      ? toNumber(row.staff_expense)
      : sumForWarehouse(profitLossOverheads.expenses);
    const rent = sumForWarehouse(profitLossOverheads.rents);
    const manualRows = (profitLossOverheads.adjustments || []).filter((entry) => String(entry.warehouse_id || "") === warehouseId);
    const manualIncome = manualRows.filter((entry) => entry.entry_type === "income").reduce((sum, entry) => sum + toNumber(entry.amount), 0);
    const manualExpense = manualRows.filter((entry) => entry.entry_type === "expense").reduce((sum, entry) => sum + toNumber(entry.amount), 0);
    return {
      expenses,
      rent,
      manualIncome,
      manualExpense,
      // Warehouse P/L is finalized by the API with overheads already applied.
      // Subtracting these here again made the displayed total disagree with
      // the row values and counted staff/rent/manual entries twice.
      netProfitLoss: toNumber(row?.profit_loss),
    };
  };

  const getProfitLossDetailsTotal = (details) => (details?.rows || []).reduce((sum, row) => {
    const type = details?.type;
    const metric = details?.metric;
    if (type === "sale") {
      const value = metric === "additional_amount" ? row.additional_amount
        : metric === "round_off" ? row.round_off
          : metric === "total_less" ? row.total_less
            : metric === "freight_amount" ? row.transport_charge
              : row.amount || row.total_amount;
      return sum + toNumber(value);
    }
    if (type === "purchase") return sum + toNumber(row.total_amount || row.net_amount_payable || row.amount);
    return sum + toNumber(row.amount);
  }, 0);

  const openProfitLossVoucherDetails = async (row, type, metric = type === "sale" ? "sale_amount" : "purchase_amount") => {
    const metricLabels = { sale_amount: "Sale Amount", purchase_amount: "Purchase Amount", additional_amount: "Total Add", round_off: "Round Off", total_less: "Total Less", freight_amount: "Freight" };
    const label = metricLabels[metric] || (type === "sale" ? "Sale Bills" : "Purchase Bills");
    const warehouseLabel = row ? (row.warehouse_name || getWarehouseName(row)) : "All Warehouses";
    setProfitLossDetails({ title: `${warehouseLabel} · ${label}`, type, metric, metricLabel: label, warehouse_id: row?.warehouse_id || row?.id || "", rows: [], loading: true });
    try {
      const params = { type };
      if (row?.warehouse_id || row?.id) params.warehouse_id = row.warehouse_id || row.id;
      if (reportFilters.profit_from_date) params.from_date = reportFilters.profit_from_date;
      if (reportFilters.profit_to_date) params.to_date = reportFilters.profit_to_date;
      const response = await API.get("/api/wh-vouchers/report/profit-loss-details", { params });
      setProfitLossDetails((current) => current ? { ...current, rows: response.data?.rows || [], total: response.data?.total || 0, loading: false } : current);
    } catch (error) {
      console.error("Failed to load profit/loss voucher details:", error);
      setProfitLossDetails((current) => current ? { ...current, rows: [], loading: false, error: error.response?.data?.error || "Unable to load bill details." } : current);
    }
  };

  const openProfitLossOverheadDetails = (row, type, entryType = "") => {
    const warehouseId = String(row?.warehouse_id || row?.id || "");
    const normalizeName = (value) => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
    const warehouseName = normalizeName(row?.warehouse_name || getWarehouseName(row));
    const source = type === "expenses" ? profitLossOverheads.expenses
      : type === "rents" ? profitLossOverheads.rents
        : profitLossOverheads.adjustments;
    const rows = (Array.isArray(source) ? source : []).filter((entry) =>
      (!warehouseId || String(entry.warehouse_id || "") === warehouseId || (warehouseName && normalizeName(entry.warehouse_name) === warehouseName)) &&
      (type !== "adjustments" || !entryType || entry.entry_type === entryType)
    );
    const labels = { expenses: "Staff Expense", rents: "Rent", adjustments: entryType === "income" ? "Manual Add" : entryType === "expense" ? "Manual Less" : "Manual Entries" };
    setProfitLossDetails({ title: `${row ? getWarehouseName(row) : "All Warehouses"} · ${labels[type]}`, type, metric: entryType, metricLabel: labels[type], warehouse_id: warehouseId, rows, loading: false });
  };

  const reloadWarehouseProfitLoss = async () => {
    reportDataCacheRef.current.clear();
    const nextFilters = { ...reportFilters, profit_loss_mode: "warehouse" };
    await loadReport("profit-loss", reportPage, nextFilters);
    const params = {};
    if (reportFilters.profit_from_date) params.from_date = reportFilters.profit_from_date;
    if (reportFilters.profit_to_date) params.to_date = reportFilters.profit_to_date;
    const response = await API.get("/api/warehouse-trading/profit-loss-overheads", { params });
    setProfitLossOverheads(response.data || { expenses: [], rents: [], adjustments: [] });
  };

  const getProfitLossReturnUrl = () => {
    const params = new URLSearchParams({ tab: "reports", report: "profit-loss", mode: "warehouse" });
    if (reportFilters.profit_from_date) params.set("from_date", reportFilters.profit_from_date);
    if (reportFilters.profit_to_date) params.set("to_date", reportFilters.profit_to_date);
    return `/warehouse-trading?${params.toString()}`;
  };

  const editProfitLossExpense = (entry) => {
    if (entry?.source_type === "cashbook") {
      if (!hasPermission(user, "cash.edit")) {
        alert("You do not have permission to edit cash book entries.");
        return;
      }
      const id = String(entry?.id || entry?._id || "");
      if (id) navigate(`/cash-book?edit=${encodeURIComponent(id)}&return_to=${encodeURIComponent(getProfitLossReturnUrl())}`);
      return;
    }
    if (!hasPermission(user, "expense.edit")) {
      alert("You do not have permission to edit this expense.");
      return;
    }
    const id = String(entry?.id || entry?._id || "");
    if (!id) return;
    navigate(`/expenses?edit=${encodeURIComponent(id)}&return_to=${encodeURIComponent(getProfitLossReturnUrl())}`);
  };

  const editProfitLossFreight = (entry) => {
    if (!hasPermission(user, "transport.manage")) {
      alert("You do not have permission to edit transport bills.");
      return;
    }
    const id = String(entry?.transport_bilti_id || "");
    if (!id) {
      alert("This Sale Bill has no linked Transport Bilti to edit.");
      return;
    }
    // This is an existing Transport Bilti ID, so do not pass source=sale.
    // The Bilti GET route interprets source=sale IDs as SaleVoucher IDs.
    const params = new URLSearchParams({ edit: id, return_to: getProfitLossReturnUrl() });
    navigate(`/transport-bilti?${params.toString()}`);
  };

  const editProfitLossManualEntry = (entry) => {
    setProfitLossManualEditingId(String(entry?.id || entry?._id || ""));
    setProfitLossManualForm({
      date: String(entry?.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
      warehouse_id: String(entry?.warehouse_id || ""),
      entry_type: entry?.entry_type === "income" ? "income" : "expense",
      amount: String(entry?.amount || ""),
      description: entry?.description || "",
    });
    setShowProfitLossManualModal(true);
  };

  const editProfitLossRent = (entry) => {
    setProfitLossRentEditingId(String(entry?.id || entry?._id || ""));
    setProfitLossRentForm({
      rent_month: String(entry?.rent_month || entry?.date || "").slice(0, 7),
      booking_date: String(entry?.booking_date || entry?.date || "").slice(0, 10),
      monthly_rent: String(entry?.amount || ""),
      remarks: entry?.remarks || entry?.description || "",
    });
    setShowProfitLossRentModal(true);
  };

  const saveProfitLossRent = async (event) => {
    event.preventDefault();
    if (!profitLossRentEditingId) return;
    setProfitLossManualSaving(true);
    try {
      await API.put(`/api/warehouse-rent-bookings/${profitLossRentEditingId}`, {
        ...profitLossRentForm,
        monthly_rent: Number(profitLossRentForm.monthly_rent),
      });
      setShowProfitLossRentModal(false);
      setProfitLossRentEditingId("");
      await reloadWarehouseProfitLoss();
      setProfitLossDetails(null);
    } catch (error) {
      alert(error?.response?.data?.error || "Unable to update warehouse rent.");
    } finally {
      setProfitLossManualSaving(false);
    }
  };

  const editProfitLossVoucher = (row, type) => {
    const voucherId = row?.id || row?._id;
    if (!voucherId) return;
    const editPermission = type === "sale" ? "warehouse.trading.sale.edit" : "warehouse.trading.purchase.edit";
    if (!hasPermission(user, editPermission)) {
      alert("You do not have permission to edit this voucher.");
      return;
    }
    profitLossReturnRef.current = true;
    setProfitLossDetails(null);
    setActiveTab("vouchers");
    setActiveVoucherType(type);
    const nextForm = { ...defaultForm(), ...row, due_date: row.due_date || row.unloading_date || "" };
    setFormData(nextForm);
    if (type === "sale") {
      const links = Array.isArray(row.against_purchase_links) ? row.against_purchase_links : [];
      setSalePurchaseLinks(links.map((item) => {
        const quantity = toNumber(item.quantity || item.weight || item.purchase_total_qty || item.total_qty);
        const rate = toNumber(item.rate);
        return {
          purchase_id: String(item.purchase_id || item.id || ""),
          voucher_no: item.voucher_no || item.purchase_voucher_no || "",
          farmer_id: String(item.farmer_id || row.against_purchase_farmer_id || ""),
          farmer_name: item.farmer_name || "",
          date: item.date || "",
          lorry_no: item.lorry_no || "",
          consignee_name: item.consignee_name || "",
          weight: quantity,
          quantity,
          rate,
          amount: toNumber(item.amount) || Number((quantity * rate).toFixed(2)),
        };
      }).filter((item) => item.purchase_id && item.quantity > 0));
    } else {
      setPurchaseBaseline({
        less_bags_weight: nextForm.less_bags_weight || "",
        moisture: nextForm.moisture || "",
        dunki: nextForm.dunki || "",
        fungus: nextForm.fungus || "",
        discolour: nextForm.discolour || "",
        others: nextForm.others || "",
        bags_claim: nextForm.bags_claim || "",
        labour: nextForm.labour || "",
        transport_charge: nextForm.transport_charge || "",
        round_off: nextForm.round_off || "",
      });
    }
    setEditId(voucherId);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelProfitLossVoucherEdit = () => {
    profitLossReturnRef.current = false;
    setEditId(null);
    setFormData(defaultForm());
    setPaymentAdjustments([]);
    setReceiptAdjustments([]);
    setSalePurchaseLinks([]);
    setPartyOutstanding(null);
    setActiveTab("reports");
    setActiveReport("profit-loss");
  };

  const downloadProfitLossDetails = async (format) => {
    if (!profitLossDetails || profitLossDetails.loading) return;
    const exportType = format === "xlsx" ? "xlsx" : "pdf";
    const safeName = String(profitLossDetails.metricLabel || profitLossDetails.type).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    try {
      if (exportType === "xlsx") {
        const params = { export: "xlsx", type: profitLossDetails.type };
        if (profitLossDetails.warehouse_id) params.warehouse_id = profitLossDetails.warehouse_id;
        if (reportFilters.profit_from_date) params.from_date = reportFilters.profit_from_date;
        if (reportFilters.profit_to_date) params.to_date = reportFilters.profit_to_date;
        if (profitLossDetails.type === "adjustments" && profitLossDetails.metric) params.entry_type = profitLossDetails.metric;
        const endpoint = ["sale", "purchase"].includes(profitLossDetails.type)
          ? "/api/wh-vouchers/report/profit-loss-details"
          : "/api/warehouse-trading/profit-loss-overheads";
        const response = await API.get(endpoint, { params, responseType: "blob" });
        const url = window.URL.createObjectURL(response.data);
        const link = document.createElement("a");
        link.href = url;
        link.download = `profit_loss_${safeName}_${new Date().toISOString().slice(0, 10)}.xlsx`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
        return;
      }

      const type = profitLossDetails.type;
      const columns = type === "sale"
        ? ["Date", "Sale Bill", "Buyer", "Product", "Sale Amount", "Add", "Round Off", "Less", "Freight"]
        : type === "purchase"
          ? ["Date", "Purchase Bill", "Farmer", "Product", "Purchase Amount"]
          : type === "adjustments"
            ? ["Date", "Warehouse", "Particulars", "Type", "Amount"]
            : ["Date", "Warehouse", "Particulars", "Amount"];
      const body = (profitLossDetails.rows || []).map((row) => type === "sale"
        ? [row.date || "", row.voucher_no || row.bill_no || "", row.buyer_name || row.company_name || "", row.product_name || "", formatMoney(row.amount || row.total_amount), formatMoney(row.additional_amount), formatMoney(row.round_off), formatMoney(row.total_less), formatMoney(row.transport_charge)]
        : type === "purchase"
          ? [row.date || "", row.voucher_no || row.bill_no || "", row.farmer_name || "", row.product_name || "", formatMoney(row.total_amount || row.net_amount_payable || row.amount)]
          : type === "adjustments"
            ? [row.date || "", row.warehouse_name || "", row.description || "", row.entry_type === "income" ? "Add" : "Less", formatMoney(row.amount)]
            : [row.date || "", row.warehouse_name || "", row.description || row.employee_name || "", formatMoney(row.amount)]);
      const document = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      document.setFontSize(14);
      document.text(profitLossDetails.title, 32, 32);
      document.setFontSize(10);
      document.text(`Entries: ${body.length} · ${profitLossDetails.metricLabel || "Amount"} total: Rs.${formatMoney(getProfitLossDetailsTotal(profitLossDetails))}`, 32, 50);
      autoTable(document, { head: [columns], body, startY: 64, styles: { fontSize: 8, cellPadding: 4 }, headStyles: { fillColor: [15, 118, 110] } });
      document.save(`profit_loss_${safeName}_${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (error) {
      console.error("Failed to download Profit/Loss details:", error);
      alert(error?.response?.data?.error || `Unable to download ${exportType.toUpperCase()}`);
    }
  };

  const saveProfitLossManualEntry = async (event) => {
    event.preventDefault();
    const selectedWarehouse = warehouses.find((warehouse) => String(warehouse.id || warehouse._id) === String(profitLossManualForm.warehouse_id));
    if (!selectedWarehouse) return;
    setProfitLossManualSaving(true);
    try {
      const payload = {
        ...profitLossManualForm,
        amount: Number(profitLossManualForm.amount),
        warehouse_name: selectedWarehouse.name || "",
      };
      if (profitLossManualEditingId) {
        await API.put(`/api/warehouse-trading/profit-loss-adjustments/${profitLossManualEditingId}`, payload);
      } else {
        await API.post("/api/warehouse-trading/profit-loss-adjustments", payload);
      }
      setProfitLossManualEditingId("");
      setProfitLossManualForm((current) => ({ ...current, amount: "", description: "" }));
      setShowProfitLossManualModal(false);
      await reloadWarehouseProfitLoss();
      setProfitLossDetails(null);
    } catch (error) {
      alert(error?.response?.data?.error || "Unable to save the manual P/L entry.");
    } finally {
      setProfitLossManualSaving(false);
    }
  };

  const deleteProfitLossManualEntry = async (entry) => {
    if (!entry?.id || !window.confirm("Delete this manual Profit/Loss entry?")) return;
    try {
      await API.delete(`/api/warehouse-trading/profit-loss-adjustments/${entry.id}`);
      setProfitLossOverheads((current) => ({
        ...current,
        adjustments: (current.adjustments || []).filter((row) => String(row.id) !== String(entry.id)),
      }));
      setProfitLossDetails((current) => current ? {
        ...current,
        rows: (current.rows || []).filter((row) => String(row.id) !== String(entry.id)),
      } : current);
    } catch (error) {
      alert(error.response?.data?.error || "Unable to delete the manual entry.");
    }
  };

  const reportColumns = {
    purchase: [
      ["sl", "S.L No", (_item, i) => i + 1],
      ["date", "Date", (item) => item.date || "-"],
      ["voucher_no", "Voucher No", (item) => item.voucher_no || "-"],
      ["warehouse", "Warehouse", (item) => getWarehouseName(item)],
      ["account", "Account", (item) => getAccountName(item)],
      ["farmer", "Farmer", (item) => item.farmer_name || getFarmerName(item)],
      ["product", "Product", (item) => getProductName(item)],
      ["packet", "Packet", (item) => formatDecimal4(item.packet || 0)],
      ["gross_weight", "Gross Wt", (item) => formatDecimal4(item.gross_weight || 0)],
      ["tare_weight", "Tare Wt", (item) => formatDecimal4(item.tare_weight || 0)],
      ["new_weight", "New Wt", (item) => formatDecimal4(Math.max(toNumber(item.gross_weight) - toNumber(item.tare_weight), 0))],
      ["dhalta", "Dhalta", (item) => formatDecimal4(item.dhalta || 0)],
      ["gross_amount", "Gross Amount", (item) => formatMoney(item.gross_amount || 0)],
      ["deduction", "Deduction", (item) => formatMoney(item.total_deduction || 0)],
      ["total_quantity", "Net Qty", (item) => formatDecimal4(item.total_quantity || 0)],
      ["total_amount", "Net Payable", (item) => formatMoney(item.total_amount || item.net_amount_payable || 0)],
      ["actions", "Actions", (item) =>
        item.legacy_purchase_entry ? (
          <span style={{ color: "#64748b" }}>Old Entry</span>
        ) : (
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" onClick={() => showPurchaseReportPreview(item)} style={{ ...btnAction, background: "#315f7d" }} title="View">View</button>
            <button type="button" onClick={() => handleEditPurchaseReport(item)} style={btnAction} title="Edit">Edit</button>
            <button type="button" onClick={() => handlePurchaseReportPDF(item.id || item._id)} style={{ ...btnAction, background: "#ea580c" }} title="Download PDF">PDF</button>
          </div>
        )
      ],
    ],
    sale: [
      ["date", "Date", (item) => formatLedgerDate(item.date)],
      ["voucher_no", "Voucher No", (item) => item.voucher_no || "-"],
      ["po_no", "P.O No", (item) => item.po_no || "-"],
      ["due_date", "Due Date", (item) => formatLedgerDate(item.due_date)],
      ["buyer", "Buyer", (item) => getBuyerName(item)],
      ["consignee", "Consignee", (item) => item.consignee_name || consignees.find((c) => String(c.id || c._id) === String(item.consignee_id))?.name || "-"],
      ["account", "Account", (item) => getAccountName(item)],
      ["warehouse", "Warehouse", (item) => getWarehouseName(item)],
      ["product", "Product", (item) => getProductName(item)],
      ["against_purchase", "Against Purchase", (item) => item.against_purchase_enabled ? `${item.against_purchase_links?.length || 0} bill` : "-"],
      ["total_quantity", "Total Quantity", (item) => formatDecimal4(item.total_quantity || 0)],
      ["total_amount", "Total Amount", (item) => formatMoney(item.total_amount || 0)],
    ],
    payment: [
      ["date", "Date", (item) => formatLedgerDate(item.date)],
      ["voucher_no", "Voucher No", (item) => item.voucher_no || "-"],
      ["party", "Farmer Name", (item) => item.farmer_name || item.party_name || getFarmerName(item) || "-"],
      ["account", "Account", (item) => item.company_account_name || getAccountName(item)],
      ["warehouse", "Warehouse", (item) => item.warehouse_name || getWarehouseName(item)],
      ["amount", "Amount", (item) => formatMoney(item.amount || 0)],
      ["adjusted", "Adjusted", (item) => formatMoney((item.adjustments || []).reduce((sum, entry) => sum + toNumber(entry.adjusted_amount), 0))],
      ["reference", "Reference", (item) => item.reference_id || item.reference_type || "-"],
      ["description", "Narration", (item) => item.description || "-"],
      ["actions", "Actions", (item) => (
        <div style={{ display: "flex", gap: 7, alignItems: "center", justifyContent: "center", flexWrap: "wrap" }} onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            onClick={() => handleEditVoucher(item.id || item._id)}
            title="Edit Payment Voucher"
            aria-label="Edit Payment Voucher"
            style={{ width: 34, height: 34, border: "none", borderRadius: 8, background: "#2563eb", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", boxShadow: "0 2px 6px rgba(0,0,0,.12)", fontSize: 12, fontWeight: 700 }}
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => handlePaymentReportPDF(item)}
            title="Download Payment Voucher PDF"
            aria-label="Download Payment Voucher PDF"
            style={{ width: 34, height: 34, border: "none", borderRadius: 8, background: "#dc2626", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", boxShadow: "0 2px 6px rgba(0,0,0,.12)" }}
          >
            <FaFilePdf size={16} />
          </button>
          <button
            type="button"
            onClick={() => sharePaymentPdfOnWhatsapp(item)}
            title="Share Payment Voucher on WhatsApp"
            aria-label="Share Payment Voucher on WhatsApp"
            style={{ width: 34, height: 34, border: "none", borderRadius: 8, background: "#16a34a", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", boxShadow: "0 2px 6px rgba(0,0,0,.12)" }}
          >
            <FaWhatsapp size={17} />
          </button>
        </div>
      )],
    ],
    "purchase-party-ledger": [
      ["date", "Date", (item) => (item.row_type === "closing" ? "" : formatLedgerDate(item.date))],
      ["farmer", "Farmer", (item) => (item.row_type === "closing" ? "" : (item.farmer_name || getFarmerName(item) || "-"))],
      ["voucher_type", "Type", (item) => (item.row_type === "closing" ? "" : (item.voucher_type || "-"))],
      ["voucher_no", "Voucher No", (item) => (item.row_type === "closing" ? "" : (item.voucher_no || "-"))],
      ["particulars", "Particulars", (item) => (item.row_type === "closing" ? "" : (item.particulars || "-"))],
      ["adjustment_details", "Adjustment Details", (item) => {
        if (item.row_type === "closing") return "";
        if (item.adjustment_details) return item.adjustment_details;
        const details = Array.isArray(item.payment_details) ? item.payment_details : [];
        if (details.length) {
          return details.map((entry) => {
            const voucher = entry.payment_voucher_no || entry.voucher_no || "Payment";
            return `${voucher}: Rs.${formatMoney(entry.adjusted_amount || 0)}`;
          }).join("; ");
        }
        if (item.voucher_type === "Payment" && item.reference_id) return String(item.reference_id);
        return "-";
      }],
      ["warehouse", "Warehouse", (item) => (item.row_type === "closing" ? "" : getWarehouseName(item))],
      ["debit", "Debit", (item) => formatMoney(item.debit || 0)],
      ["credit", "Credit", (item) => {
        if (item.row_type === "closing") {
          return formatMoney(item.credit || 0);
        }
        const amount = formatMoney(item.credit || 0);
        if (item.voucher_type !== "Purchase") {
          return amount;
        }
        return (
          <button
            type="button"
            onClick={() => showPurchaseReportPreview(item, true)}
            style={{
              border: "none",
              background: "transparent",
              color: "#0f766e",
              cursor: "pointer",
              textDecoration: "underline",
              padding: 0,
              font: "inherit",
            }}
            title="Open purchase details"
          >
            {amount}
          </button>
        );
      }],
      ["balance", "Balance", (item) => {
        return formatMoney(Math.abs(item.balance || 0));
      }],
    ],
    "sale-party-ledger": [
      ["date", "Date", (item) => (item.row_type === "closing" ? "" : formatLedgerDate(item.date))],
      ["party", "Party Name", (item) => (item.row_type === "closing" ? `Closing Balance (${item.closing_side})` : getBuyerName(item))],
      ["account", "Company Account", (item) => (item.row_type === "closing" ? "" : (item.company_account_name || getAccountName(item) || "-"))],
      ["voucher_type", "Type", (item) => (item.row_type === "closing" ? "" : (item.voucher_type || "-"))],
      ["voucher_no", "Voucher / Bill No", (item) => (item.row_type === "closing" ? "" : (item.voucher_no || item.bill_no || "-"))],
      ["product", "Product", (item) => (item.row_type === "closing" ? "" : (item.product_name || getProductName(item) || "-"))],
      ["quantity", "Qty", (item) => (item.row_type === "closing" ? "" : formatDecimal4(item.quantity ?? item.total_quantity ?? item.unloading_qty ?? 0))],
      ["rate", "Rate", (item) => (item.row_type === "closing" ? "" : formatMoney(item.rate || 0))],
      ["gross_amount", "Gross / Sale Amount", (item) => (item.row_type === "closing" ? "" : formatMoney(item.gross_amount ?? item.sale_amount ?? item.total_amount ?? 0))],
      ["adjustment", "Adjustment", (item) => {
        if (item.row_type === "closing") return "";
        const details = Array.isArray(item.receipt_details) ? item.receipt_details : [];
        const lines = String(item.voucher_type || "") === "Receipt" && details.length
          ? details.map((detail) => {
              const paymentDate = formatLedgerDate(detail.receipt_date || "");
              const paymentVoucher = detail.receipt_voucher_no || "-";
              const saleDate = formatLedgerDate(detail.sale_date || detail.date || "");
              const saleVoucher = detail.sale_voucher_no || detail.voucher_no || "-";
              const billAmount = detail.sale_amount ?? detail.sale_total_amount ?? detail.amount ?? 0;
              const adjustedAmount = detail.adjusted_amount || 0;
              return `${paymentDate || "-"} | ${paymentVoucher} | Bill ${saleDate || "-"} | ${saleVoucher} | Bill Amount Rs.${formatMoney(billAmount)} | Adjusted Rs.${formatMoney(adjustedAmount)}`;
            })
          : String(item.adjustment_details || item.particulars || "-").split("; ").filter(Boolean);
        return (
          <div style={{ whiteSpace: "pre-line", lineHeight: 1.35 }}>
            {lines.map((line, index) => <div key={`${item.id || item._id || "row"}-adj-${index}`}>{line}</div>)}
          </div>
        );
      }],
      ["warehouse", "Warehouse", (item) => (item.row_type === "closing" ? "" : getWarehouseName(item))],
      ["debit", "Debit", (item) => formatMoney(item.debit || 0)],
      ["credit", "Credit", (item) => formatMoney(item.credit || 0)],
      ["balance", "Balance", (item) => formatMoney(Math.abs(item.balance || item.bill_balance || 0))],
    ],
    "sale-followup": [
      ["date", "Date", (item) => formatLedgerDate(item.date)],
      ["party", "Buyer", (item) => (item.party_name || item.buyer_name || item.company_name || "-")],
      ["account", "Account", (item) => getAccountName(item)],
      ["voucher_no", "Voucher No", (item) => (item.voucher_no || "-")],
      ["unloading_date", "Unloading Date", (item) => formatLedgerDate(item.unloading_date || "")],
      ["due_date", "Due Date", (item) => formatLedgerDate(item.due_date || item.unloading_date || "")],
      ["due_days", "Due Days", (item) => (item.due_days !== undefined ? item.due_days : diffDays(item.unloading_date, item.due_date))],
      ["overdue_days", "Overdue Days", (item) => {
        const overdueDays = Number(item.overdue_days ?? item.days_overdue ?? 0);
        return Number.isFinite(overdueDays) && overdueDays > 0 ? String(Math.floor(overdueDays)) : "0";
      }],
      ["followup_status_label", "Status", (item) => (item.followup_status_label || item.followup_status || "Payment Pending")],
      ["balance", "Balance", (item) => formatMoney(Math.abs(item.balance || item.bill_balance || item.outstanding || 0))],
      ["actions", "Actions", (item) => {
        const email = String(item.contact_email || item.buyer_email || item.consignee_email || "").trim();
        const mobileRaw = String(item.contact_mobile || item.buyer_mobile || item.consignee_mobile || "").trim();
        const mobile = mobileRaw.replace(/\D/g, "");
        const whatsappNumber = mobile.length === 10 ? `91${mobile}` : mobile;
        const dueDate = item.due_date || item.unloading_date || "";
        const rowId = String(item.id || item._id || item.voucher_no || "").trim();
        const isPaymentMenuOpen = rowId && saleFollowupPaymentMenuId === rowId;
        const statusLabel = String(item.followup_status || "payment_pending").toLowerCase() === "payment_done"
          ? "Payment Done"
          : "Payment Pending";
        const subject = `Payment follow-up - ${item.voucher_no || "Sale Bill"}`;
        const messageLines = [
          `Dear ${item.party_name || item.buyer_name || item.company_name || "Party"},`,
          "",
          `Sale Bill: ${item.voucher_no || "-"}`,
          `Outstanding Balance: Rs.${formatMoney(Math.abs(item.balance || 0))}`,
          dueDate ? `Due Date: ${formatLedgerDate(dueDate)}` : "Due Date: Not set",
          Number(item.overdue_days ?? item.days_overdue ?? 0) > 0
            ? `Overdue Days: ${Math.floor(Number(item.overdue_days ?? item.days_overdue ?? 0))}`
            : "",
          "",
          statusLabel === "Payment Done"
            ? "Payment has been received against this bill."
            : "Payment is pending against this bill.",
        ].filter(Boolean);
        const message = messageLines.join("\n");

        const shareSaleFollowupPdf = async (channel) => {
          try {
            const saleId = item.id || item._id;
            if (!saleId) throw new Error("Sale bill ID not available");
            const response = await API.get(`/api/wh-vouchers/sale/${saleId}/pdf`, { responseType: "blob" });
            const pdfBlob = new Blob([response.data], { type: "application/pdf" });
            const fileName = `Sale-Bill-${item.voucher_no || saleId}.pdf`;
            const pdfFile = new File([pdfBlob], fileName, { type: "application/pdf" });

            // Native share with the PDF file gives Mail/WhatsApp-compatible attachment
            // support where the browser/device exposes file sharing.
            if (typeof navigator !== "undefined" && navigator.share) {
              const shareData = { title: subject, text: message, files: [pdfFile] };
              const canShareFile = typeof navigator.canShare === "function"
                ? navigator.canShare({ files: [pdfFile] })
                : false;
              if (canShareFile) {
                await navigator.share(shareData);
                return;
              }
            }

            const pdfUrl = window.URL.createObjectURL(pdfBlob);
            const link = document.createElement("a");
            link.href = pdfUrl;
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            link.remove();

            if (channel === "whatsapp") {
              window.open(`https://wa.me/${whatsappNumber || ""}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
              alert("PDF downloaded. This browser cannot attach files directly to WhatsApp from the web share; please attach the downloaded PDF.");
            } else {
              if (email) {
                window.location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${message}\n\nPDF downloaded as: ${fileName}`)}`;
              } else {
                alert("Buyer email is not available. The PDF has been downloaded.");
              }
            }

            window.setTimeout(() => window.URL.revokeObjectURL(pdfUrl), 1500);
          } catch (err) {
            if (err?.name === "AbortError") return;
            console.error("Sale follow-up share failed:", err);
            alert(err?.response?.data?.error || err?.message || "Unable to prepare the sale bill PDF.");
          }
        };

        return (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", position: "relative" }}>
            <button
              type="button"
              onClick={() => setSaleFollowupPaymentMenuId(isPaymentMenuOpen ? "" : rowId)}
              style={{ ...btnAction, background: statusLabel === "Payment Done" ? "#15803d" : "#2563eb", padding: "6px 10px" }}
              title="View payment status and due date"
            >
              Payment ▾
            </button>

            {isPaymentMenuOpen && (
              <div
                style={{
                  position: "absolute",
                  right: 0,
                  top: "calc(100% + 6px)",
                  zIndex: 50,
                  minWidth: 240,
                  padding: 10,
                  background: "#fff",
                  border: "1px solid #cbd5e1",
                  borderRadius: 10,
                  boxShadow: "0 14px 30px rgba(15,23,42,.16)",
                }}
              >
                <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>Payment Status</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: statusLabel === "Payment Done" ? "#166534" : "#1d4ed8", marginTop: 2 }}>{statusLabel}</div>
                <div style={{ borderTop: "1px solid #e2e8f0", margin: "8px 0" }} />
                <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>Due Date</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", marginTop: 2 }}>{dueDate ? formatLedgerDate(dueDate) : "Not set"}</div>
                <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                  Overdue Days: {Math.max(0, Math.floor(Number(item.overdue_days ?? item.days_overdue ?? 0) || 0))}
                </div>
                <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>Balance: Rs.{formatMoney(Math.abs(item.balance || 0))}</div>
                <div style={{ display: "flex", gap: 6, marginTop: 9 }}>
                  <button type="button" onClick={() => { void shareSaleFollowupPdf("mail"); }} style={{ ...btnAction, padding: "6px 9px", background: email ? "#0f766e" : "#cbd5e1" }} disabled={!email}>
                    Mail + PDF
                  </button>
                  <button type="button" onClick={() => { void shareSaleFollowupPdf("whatsapp"); }} style={{ ...btnAction, padding: "6px 9px", background: whatsappNumber ? "#15803d" : "#cbd5e1" }} disabled={!whatsappNumber}>
                    WhatsApp + PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      }],
    ],
    "warehouse-stock": [
      ["warehouse", "Warehouse", (item) => getWarehouseName(item)],
      ["account", "Account Name", (item) => getAccountName(item)],
      ["product", "Product", (item) => getProductName(item)],
      ["purchase_qty", "Purchase Qty", (item) => (
        <button type="button" onClick={() => openStockDrilldown(item, "purchase")} style={linkButtonStyle}>
          {formatDecimal4(item.purchase_qty || 0)}
        </button>
      )],
      ["sale_qty", "Sale Qty", (item) => (
        <button type="button" onClick={() => openStockDrilldown(item, "sale")} style={linkButtonStyle}>
          {formatDecimal4(item.sale_qty || 0)}
        </button>
      )],
      ["stock_qty", "Stock Qty", (item) => (
        <button type="button" onClick={() => openStockDrilldown(item, "stock")} style={linkButtonStyle}>
          {formatDecimal4(item.stock_qty || 0)}
        </button>
      )],
      ["avg_rate", "Avg Rate", (item) => formatMoney(item.avg_rate || 0)],
      ["stock_amount", "Stock Amount", (item) => formatMoney(item.stock_amount || 0)],
    ],
    "fifo-stock": [
      ["date", "Purchase Date", (item) => item.date || "-"],
      ["voucher_no", "Voucher No", (item) => item.voucher_no || "-"],
      ["warehouse", "Warehouse", (item) => getWarehouseName(item)],
      ["product", "Product", (item) => getProductName(item)],
      ["purchase_qty", "Purchase Qty", (item) => formatDecimal4(item.purchase_qty || 0)],
      ["remaining_qty", "FIFO Balance Qty", (item) => formatDecimal4(item.remaining_qty || 0)],
      ["gross_weight", "Gross Wt", (item) => formatDecimal4(item.gross_weight || 0)],
      ["rate", "FIFO Rate", (item) => formatMoney(item.rate || 0)],
      ["amount", "FIFO Amount", (item) => formatMoney(item.amount || 0)],
    ],
    "profit-loss": profitLossMode === "warehouse" ? [
      ["warehouse", "Warehouse", (item) => item.warehouse_name || getWarehouseName(item)],
      ["purchase_count", "Purchase Bills", (item) => (
        <button type="button" onClick={() => openProfitLossVoucherDetails(item, "purchase", "purchase_amount")} style={linkButtonStyle}>
          {Number(item.purchase_count || 0)}
        </button>
      )],
      ["purchase_qty", "Purchase Qty", (item) => formatDecimal4(item.purchase_qty || 0)],
      ["purchase_rate", "Purchase Rate", (item) => formatMoney(item.purchase_rate || 0)],
      ["purchase_amount", "Purchase Amount", (item) => (
        <button type="button" onClick={() => openProfitLossVoucherDetails(item, "purchase", "purchase_amount")} style={linkButtonStyle}>
          {formatMoney(item.purchase_amount || 0)}
        </button>
      )],
      ["sale_count", "Sale Bills", (item) => (
        <button type="button" onClick={() => openProfitLossVoucherDetails(item, "sale", "sale_amount")} style={linkButtonStyle}>
          {Number(item.sale_count || 0)}
        </button>
      )],
      ["sale_qty", "Sale Qty", (item) => formatDecimal4(item.sale_qty || 0)],
      ["sale_rate", "Sale Rate", (item) => formatMoney(item.sale_rate || 0)],
      ["gross_amount", "Sale Amount", (item) => (
        <button type="button" onClick={() => openProfitLossVoucherDetails(item, "sale", "sale_amount")} style={linkButtonStyle}>
          {formatMoney(item.sale_amount || item.gross_amount || 0)}
        </button>
      )],
      ["additional_amount", "Total Add", (item) => <button type="button" onClick={() => openProfitLossVoucherDetails(item, "sale", "additional_amount")} style={linkButtonStyle}>{formatMoney(item.additional_amount || 0)}</button>],
      ["round_off", "Round Off", (item) => <button type="button" onClick={() => openProfitLossVoucherDetails(item, "sale", "round_off")} style={linkButtonStyle}>{formatMoney(item.round_off || 0)}</button>],
      ["total_less", "Total Less", (item) => (
        <button type="button" onClick={() => openProfitLossVoucherDetails(item, "sale", "total_less")} style={linkButtonStyle}>
          {formatMoney(item.total_less ?? item.total_deduction ?? 0)}
        </button>
      )],
      ["freight_amount", "Freight", (item) => (
        <button type="button" onClick={() => openProfitLossVoucherDetails(item, "sale", "freight_amount")} style={linkButtonStyle}>
          {formatMoney(item.freight_amount || 0)}
        </button>
      )],
      ["staff_expense", "Staff Expense", (item) => {
        const figures = getWarehouseProfitLossFigures(item);
        return <button type="button" onClick={() => openProfitLossOverheadDetails(item, "expenses")} style={linkButtonStyle}>{formatMoney(figures.expenses)}</button>;
      }],
      ["rent_amount", "Rent", (item) => {
        const figures = getWarehouseProfitLossFigures(item);
        return <button type="button" onClick={() => openProfitLossOverheadDetails(item, "rents")} style={linkButtonStyle}>{formatMoney(figures.rent)}</button>;
      }],
      ["manual_income", "Manual Add", (item) => {
        const figures = getWarehouseProfitLossFigures(item);
        return <button type="button" onClick={() => openProfitLossOverheadDetails(item, "adjustments")} style={linkButtonStyle}>{formatMoney(figures.manualIncome)}</button>;
      }],
      ["manual_expense", "Manual Less", (item) => {
        const figures = getWarehouseProfitLossFigures(item);
        return <button type="button" onClick={() => openProfitLossOverheadDetails(item, "adjustments")} style={linkButtonStyle}>{formatMoney(figures.manualExpense)}</button>;
      }],
      ["profit_loss", "Profit/Loss", (item) => (
        <span style={{ color: getWarehouseProfitLossFigures(item).netProfitLoss >= 0 ? "#16a34a" : "#dc2626", fontWeight: 800 }}>
          {formatMoney(getWarehouseProfitLossFigures(item).netProfitLoss)}
        </span>
      )],
    ] : [
      ["date", "Date", (item) => formatLedgerDate(item.date)],
      ["voucher_no", "Sale Inv", (item) => item.voucher_no || item.bill_no || "-"],
      ["farmer_name", "Farmer", (item) => item.farmer_name || getFarmerName(item) || "-"],
      ["buyer_name", "Buyer", (item) => item.buyer_name || getBuyerName(item) || "-"],
      ["consignee_name", "Consignee", (item) => item.consignee_name || "-"],
      ["purchase_amount", "P.Amount", (item) => formatMoney(item.purchase_amount || item.direct_purchase_amount || 0)],
      ["allocated_warehouse_expense", "Allocated Warehouse Expense", (item) => formatMoney(item.allocated_warehouse_expense || 0)],
      ["gross_amount", "S.Amount", (item) => formatMoney(item.gross_amount || item.amount || item.sale_amount || 0)],
      ["additional_amount", "Add", (item) => formatMoney(item.additional_amount || 0)],
      ["total_less", "Less", (item) => formatMoney(item.total_less || item.total_deduction || 0)],
      ["profit_loss", "P/L", (item) => (
        <button type="button" onClick={() => showSaleReportPreview(item)} style={{ ...linkButtonStyle, color: Number(item.profit_loss || 0) >= 0 ? "#16a34a" : "#dc2626", fontWeight: 800 }}>
          {formatMoney(item.profit_loss || 0)}
        </button>
      )],
    ],
  };

  const activeReportColumns = reportColumns[activeReport] || (activeReport === "sale-journey" ? reportColumns["sale-party-ledger"] : reportColumns.sale);
  const currentReportRows = activeReport === "warehouse-stock" ? warehouseStockReport : reportData;
  const displayReportData = useMemo(() => {
    if (activeReport === "sale-followup") {
      const rows = Array.isArray(reportData) ? reportData : [];
      if (saleFollowupFilter === "all") return rows;
      return rows.filter((row) => String(row.followup_status || "pending").toLowerCase() === saleFollowupFilter);
    }
    if (activeReport !== "purchase-party-ledger" && activeReport !== "sale-party-ledger") return Array.isArray(currentReportRows) ? currentReportRows : [];
    const entries = (Array.isArray(reportData) ? reportData : []).filter((row) => row.row_type !== "closing");
    const ledgerPartyName = (row) => activeReport === "purchase-party-ledger"
      ? (row.farmer_name || getFarmerName(row) || "Unknown Farmer")
      : (getBuyerName(row) || row.party_name || row.buyer_name || row.company_name || row.consignee_name || "Unknown Party");
    const ledgerGroupKey = (row) => `${ledgerPartyName(row)}::${row.company_account_id || row.company_account_name || row.account_name || ""}`;
    // Sale Party Ledger supports two views:
    // 1) Normal: one Sale row with gross debit and all F2 deductions as one credit,
    //    while receipts remain separate credit entries.
    // 2) Detailed: every Claim/Shortage/CD/Freight/Others/Adjustment/TDS is shown separately.
    const ledgerEntries = activeReport === "sale-party-ledger" && !reportFilters.details_of_deduction
      ? (() => {
          const saleRows = entries.filter((row) => String(row.voucher_type || "") === "Sale");
          const deductionRows = entries.filter((row) => String(row.voucher_type || "").startsWith("Sale - ") && row.ledger_component && row.ledger_component !== "additional_amount");
          const additionalRows = entries.filter((row) => String(row.voucher_type || "") === "Sale - Add Amount" && row.ledger_component === "additional_amount");
          const receiptRows = entries.filter((row) => String(row.voucher_type || "") === "Receipt");
          const deductionsBySale = new Map();
          deductionRows.forEach((row) => {
            const key = String(row.sale_id || "");
            if (!key) return;
            const list = deductionsBySale.get(key) || [];
            list.push(row);
            deductionsBySale.set(key, list);
          });
          const normalSales = saleRows.map((sale) => {
            const saleId = String(sale.sale_id || sale.id || sale._id || "");
            const parts = deductionsBySale.get(saleId) || [];
            const deductionTotal = parts.reduce((sum, row) => sum + toNumber(row.credit || row.journal_amount || 0), 0);
            const deductionLabels = parts
              .map((row) => String(row.voucher_type || "").replace(/^Sale\s*-\s*/, ""))
              .filter(Boolean)
              .join(", ");
            return {
              ...sale,
              particulars: deductionLabels
                ? `Sale Bill ${sale.voucher_no || ""} | Less: ${deductionLabels}`
                : `Sale Bill ${sale.voucher_no || ""}`.trim(),
              adjustment_details: deductionLabels
                ? `Total deductions: Rs.${formatMoney(deductionTotal)}`
                : "",
              journal_amount: Number(deductionTotal.toFixed(2)),
              deduction_total: Number(deductionTotal.toFixed(2)),
              debit: Number(toNumber(sale.debit || sale.sale_amount || sale.amount || 0).toFixed(2)),
              credit: Number(deductionTotal.toFixed(2)),
              voucher_type: "Sale",
              ledger_view: "normal",
            };
          });
          return [...normalSales, ...additionalRows, ...receiptRows];
        })()
      : entries;

    const sorted = ledgerEntries.slice().sort((a, b) => {
      const leftParty = ledgerGroupKey(a);
      const rightParty = ledgerGroupKey(b);
      const partyCmp = String(leftParty).localeCompare(String(rightParty));
      if (partyCmp) return partyCmp;
      const dateCmp = String(a.date || "").localeCompare(String(b.date || ""));
      if (dateCmp) return dateCmp;
      return String(a.voucher_no || "").localeCompare(String(b.voucher_no || ""));
    });
    const grouped = [];
    let currentGroup = null;
    let currentParty = null;
    let currentAccount = null;
    let running = 0;
    let farmerDebit = 0;
    let farmerCredit = 0;
    const pushClosing = () => {
      if (!currentGroup) return;
      grouped.push({
        row_type: "closing",
        farmer_name: currentParty,
        party_name: currentParty,
        company_account_name: currentAccount,
        debit: farmerDebit,
        credit: farmerCredit,
        balance: running,
        closing_side: running > 0 ? "DR" : "CR",
      });
    };
    sorted.forEach((row) => {
      const partyName = ledgerPartyName(row);
      const groupKey = ledgerGroupKey(row);
      if (currentGroup && groupKey !== currentGroup) {
        pushClosing();
        running = 0;
        farmerDebit = 0;
        farmerCredit = 0;
      }
      currentGroup = groupKey;
      currentParty = partyName;
      currentAccount = getAccountName(row);
      const debit = toNumber(row.debit || 0);
      const credit = toNumber(row.credit || 0);
      running += debit - credit;
      farmerDebit += debit;
      farmerCredit += credit;
      const isRepeatedSaleParty = activeReport === "sale-party-ledger"
        && grouped.length > 0
        && grouped[grouped.length - 1]?.row_type === "entry"
        && String(grouped[grouped.length - 1]?.party_name || "") === String(partyName || "")
        && String(grouped[grouped.length - 1]?.company_account_id || grouped[grouped.length - 1]?.company_account_name || "") === String(row.company_account_id || row.company_account_name || row.account_name || "");
      grouped.push({
        ...row,
        farmer_name: activeReport === "purchase-party-ledger" ? partyName : row.farmer_name,
        party_name: activeReport === "sale-party-ledger" ? (isRepeatedSaleParty ? "" : partyName) : row.party_name,
        balance: Number(running.toFixed(4)),
        row_type: "entry",
      });
    });
    pushClosing();
    return grouped;
  }, [activeReport, currentReportRows, reportData, farmers, buyerNames, companyAccounts, saleFollowupFilter, reportFilters.details_of_deduction]);
  const saleFollowupRows = activeReport === "sale-followup" ? displayReportData : [];
  const purchasePartyLedgerCompanyAccounts = useMemo(() => {
    if (Array.isArray(reportFilterOptions.accounts) && reportFilterOptions.accounts.length) {
      return reportFilterOptions.accounts;
    }
    const ids = new Set((reportFilterOptions.account_ids || []).map(String));
    return companyAccounts.filter((account) => ids.has(String(account.id || account._id || "")));
  }, [companyAccounts, reportFilterOptions.account_ids, reportFilterOptions.accounts]);

  const purchasePartyLedgerWarehouses = useMemo(() => {
    if (Array.isArray(reportFilterOptions.warehouses) && reportFilterOptions.warehouses.length) {
      return reportFilterOptions.warehouses;
    }
    const ids = new Set((reportFilterOptions.warehouse_ids || []).map(String));
    return warehouses.filter((warehouse) => ids.has(String(warehouse.id || warehouse._id || "")));
  }, [warehouses, reportFilterOptions.warehouse_ids, reportFilterOptions.warehouses]);

  const purchasePartyLedgerFarmers = useMemo(() => {
    if (Array.isArray(reportFilterOptions.farmers) && reportFilterOptions.farmers.length) {
      return reportFilterOptions.farmers;
    }
    const ids = new Set((reportFilterOptions.farmer_ids || []).map(String));
    return farmers.filter((farmer) => ids.has(String(farmer.id || farmer._id || "")));
  }, [farmers, reportFilterOptions.farmer_ids, reportFilterOptions.farmers]);

  const saleReportAccounts = purchasePartyLedgerCompanyAccounts;
  const saleReportWarehouses = purchasePartyLedgerWarehouses;
  const saleReportFarmers = purchasePartyLedgerFarmers;

  const profitLossBuyerOptions = useMemo(() => {
    const map = new Map();
    const add = (item) => {
      const value = String(item?.id ?? item?._id ?? item?.legacy_id ?? "").trim();
      const label = String(item?.name ?? item?.buyer_name ?? item?.company_name ?? item?.party_name ?? "").trim();
      if (!value || !label || label === "-") return;
      map.set(value, { id: value, name: label });
    };
    (profitLossFilterOptions.buyers || []).forEach(add);
    (buyerNames || []).forEach(add);
    (companies || []).forEach(add);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [buyerNames, companies, profitLossFilterOptions.buyers]);

  const profitLossConsigneeOptions = useMemo(() => {
    const map = new Map();
    const add = (item) => {
      const value = String(item?.id ?? item?._id ?? item?.legacy_id ?? "").trim();
      const label = String(item?.name ?? item?.consignee_name ?? "").trim();
      if (!value || !label || label === "-") return;
      map.set(value, { id: value, name: label });
    };
    (profitLossFilterOptions.consignees || []).forEach(add);
    (consignees || []).forEach(add);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [consignees, profitLossFilterOptions.consignees]);

  const profitLossFarmerOptions = useMemo(() => {
    const map = new Map();
    const add = (item) => {
      const value = String(item?.id ?? item?._id ?? item?.legacy_id ?? "").trim();
      const label = String(item?.name ?? item?.farmer_name ?? item?.account_holder_name ?? "").trim();
      if (!value || !label || label === "-") return;
      map.set(value, { id: value, name: label });
    };
    (profitLossFilterOptions.farmers || []).forEach(add);
    (farmers || []).forEach(add);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [farmers, profitLossFilterOptions.farmers]);

  const saleReportBuyers = useMemo(() => {
    const byId = new Map();
    const add = (item) => {
      const id = String(item?.id || item?._id || item?.legacy_id || "").trim();
      const name = String(item?.name || item?.buyer_name || item?.company_name || item?.party_name || "").trim();
      if (id && name && name !== "-") byId.set(id, { ...item, id, name });
    };

    (reportFilterOptions.buyers || []).forEach(add);
    const ids = new Set((reportFilterOptions.buyer_ids || []).map(String));
    buyerNames.filter((buyer) => !ids.size || ids.has(String(buyer.id || buyer._id || ""))).forEach(add);
    companies.filter((company) => !ids.size || ids.has(String(company.id || company._id || ""))).forEach((company) => {
      add({ ...company, name: company.name || company.company_name });
    });

    return Array.from(byId.values()).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base" }));
  }, [buyerNames, companies, reportFilterOptions.buyer_ids, reportFilterOptions.buyers]);

  const normalizedGlobalSearch = String(globalSearch || "").trim().toLowerCase();
  const matchesGlobalSearch = (value) =>
    !normalizedGlobalSearch || String(value ?? "").toLowerCase().includes(normalizedGlobalSearch);
  const matchesAnyValue = (values) => values.some((value) => matchesGlobalSearch(value));
  // Voucher table data is already filtered, sorted and paginated by MongoDB.
  // Do not run a second client-side filter/sort/slice over the complete dataset.
  const filteredVoucherListAll = list;
  const filteredVoucherList = list;

  // Receipt table: Company column must show the selected/pending Buyer/Party name.
  // Keep this display-only so Receipt save/adjustment logic is unchanged.
  const resolveReceiptBuyerDisplayName = (item) => {
    const raw = item?.data && typeof item.data === "object" ? item.data : {};
    const buyerId = String(
      item?.buyer_id ||
      item?.company_id ||
      raw?.buyer_id ||
      raw?.company_id ||
      ""
    ).trim();

    const pendingBuyer = (Array.isArray(pendingReceiptBuyers) ? pendingReceiptBuyers : []).find((row) => {
      const rowId = String(row?.buyer_id || row?.company_id || row?.id || row?._id || "").trim();
      return buyerId && rowId && rowId === buyerId;
    }) || {};
    const buyer = buyerId ? (buyerById.get(buyerId) || {}) : {};
    const company = buyerId ? (companyById.get(buyerId) || {}) : {};

    const candidates = [
      item?.receipt_buyer_name,
      item?.buyer_name,
      item?.party_name,
      raw?.receipt_buyer_name,
      raw?.buyer_name,
      raw?.party_name,
      pendingBuyer?.buyer_name,
      pendingBuyer?.party_name,
      pendingBuyer?.company_name,
      pendingBuyer?.name,
      buyer?.name,
      buyer?.buyer_name,
      buyer?.company_name,
      buyer?.party_name,
      company?.name,
      company?.company_name,
      company?.buyer_name,
      company?.party_name,
      item?.company_name,
      raw?.company_name,
      item?.company_account_name,
      item?.account_name,
    ];

    const found = candidates.find((value) => {
      const name = String(value ?? "").trim();
      return name && name !== "-" && name.toLowerCase() !== "unknown party";
    });
    return found || "-";
  };

  const receiptDisplayVoucherList = activeVoucherType === "receipt"
    ? filteredVoucherList.map((item) => {
        const buyerName = resolveReceiptBuyerDisplayName(item);
        return {
          ...item,
          receipt_buyer_name: buyerName,
          buyer_name: item?.buyer_name || (buyerName !== "-" ? buyerName : ""),
          party_name: item?.party_name || (buyerName !== "-" ? buyerName : ""),
          company_name: buyerName !== "-" ? buyerName : (item?.company_name || ""),
        };
      })
    : filteredVoucherList;

  const filteredReportDataAll = useMemo(() => {
    const serverPagedReport = ["sale", "purchase", "payment", "warehouse-stock", "fifo-stock", "profit-loss"].includes(activeReport);
    // Sale/Purchase search is already applied in MongoDB before pagination.
    if (serverPagedReport || !normalizedGlobalSearch) return displayReportData;
    return displayReportData.filter((item) =>
      matchesAnyValue([
        item.voucher_no,
        item.bill_no,
        item.date,
        item.party_name,
        item.farmer_name,
        getFarmerName(item),
        item.buyer_name,
        item.company_name,
        item.company_account_name,
        item.warehouse_name,
        getWarehouseName(item),
        item.location_name,
        item.product_name,
        item.description,
        item.reference_id,
        item.lorry_no,
        item.po_no,
        item.due_date,
        item.quantity,
        item.total_qty,
        item.amount,
        item.net_amount,
        item.net_receivable_amount,
        item.outstanding,
      ])
    );
  }, [displayReportData, normalizedGlobalSearch]);
  const profitLossSummaryTotals = useMemo(() => filteredReportDataAll.reduce((totals, row) => {
    const figures = getWarehouseProfitLossFigures(row);
    totals.purchaseCount += Number(row.purchase_count || 0);
    totals.purchaseAmount += toNumber(row.purchase_amount);
    totals.saleCount += Number(row.sale_count || 0);
    totals.saleAmount += toNumber(row.sale_amount || row.gross_amount);
    totals.additionalAmount += toNumber(row.additional_amount);
    totals.roundOff += toNumber(row.round_off);
    totals.totalLess += toNumber(row.total_less ?? row.total_deduction);
    totals.freightAmount += toNumber(row.freight_amount);
    totals.staffExpenses += figures.expenses;
    totals.rent += figures.rent;
    totals.manualIncome += figures.manualIncome;
    totals.manualExpense += figures.manualExpense;
    totals.netProfitLoss += figures.netProfitLoss;
    return totals;
  }, {
    purchaseCount: 0,
    purchaseAmount: 0,
    saleCount: 0,
    saleAmount: 0,
    additionalAmount: 0,
    roundOff: 0,
    totalLess: 0,
    freightAmount: 0,
    staffExpenses: 0,
    rent: 0,
    manualIncome: 0,
    manualExpense: 0,
    netProfitLoss: 0,
  }), [filteredReportDataAll, profitLossOverheads]);
  const filteredReportData = useMemo(() => {
    const serverPagedReport = ["sale", "purchase", "payment", "warehouse-stock", "fifo-stock", "profit-loss"].includes(activeReport);
    if (serverPagedReport) return filteredReportDataAll;
    const start = (reportPage - 1) * PAGE_SIZE;
    return filteredReportDataAll.slice(start, start + PAGE_SIZE);
  }, [filteredReportDataAll, reportPage, activeReport]);
  useEffect(() => {
    setVoucherPage(1);
  }, [activeVoucherType, normalizedGlobalSearch]);
  useEffect(() => {
    setReportPage(1);
    }, [activeReport, normalizedGlobalSearch, saleFollowupFilter, reportFilters.farmer_id, reportFilters.warehouse_id, reportFilters.company_account_id, reportFilters.sale_buyer_id, reportFilters.sale_company_account_id, reportFilters.sale_journey_token, reportFilters.sale_lorry_no, reportFilters.sale_bill_no, reportFilters.profit_loss_mode, reportFilters.profit_from_date, reportFilters.profit_to_date, reportFilters.profit_location_id, reportFilters.profit_employee_id, reportFilters.profit_farmer_id]);
  useEffect(() => {
    setVoucherPage((current) => Math.min(current, Math.max(1, Number(voucherPageInfo.totalPages || 1))));
  }, [voucherPageInfo.totalPages]);
  useEffect(() => {
    const serverPagedReport = ["sale", "purchase", "payment", "warehouse-stock", "fifo-stock", "profit-loss"].includes(activeReport);
    const totalPages = serverPagedReport
      ? Math.max(1, Math.ceil(Number(reportPageInfo.total || 0) / Number(reportPageInfo.pageSize || PAGE_SIZE)))
      : Math.max(1, Math.ceil(filteredReportDataAll.length / PAGE_SIZE));
    setReportPage((current) => Math.min(current, totalPages));
  }, [activeReport, reportPageInfo.total, reportPageInfo.pageSize, filteredReportDataAll.length]);
  const saleFollowupCounts = useMemo(() => {
    const counts = { all: filteredReportDataAll.length, payment_done: 0, unloading_pending: 0, pending: 0 };
    filteredReportDataAll.forEach((row) => {
      const status = String(row.followup_status || "pending").toLowerCase();
      if (counts[status] !== undefined) counts[status] += 1;
    });
    return counts;
  }, [filteredReportDataAll]);

  const purchaseReportRows = useMemo(() => {
    const rows = Array.isArray(filteredReportDataAll) ? filteredReportDataAll : [];
    return rows.filter((row) => row && (row.id || row._id || row.voucher_no));
  }, [filteredReportDataAll]);

  const currentPurchasePreviewIndex = purchasePreviewRow
    ? purchaseReportRows.findIndex((row) => String(getRecordId(row)) === String(getRecordId(purchasePreviewRow)))
    : -1;

  const navigatePurchasePreview = (direction) => {
    if (currentPurchasePreviewIndex < 0) return;
    const targetIndex = currentPurchasePreviewIndex + direction;
    const targetRow = purchaseReportRows[targetIndex];
    if (targetRow) {
      setPurchasePreviewRow(targetRow);
    }
  };
  const totalVoucherPages = Math.max(1, Number(voucherPageInfo.totalPages || 1));
  const totalReportPages = ["sale", "purchase", "payment", "warehouse-stock", "fifo-stock", "profit-loss"].includes(activeReport)
    ? (reportPageInfo.hasMore ? reportPage + 1 : reportPage)
    : Math.max(1, Math.ceil(filteredReportDataAll.length / PAGE_SIZE));
  const renderPaginationBar = (page, totalPages, onPrev, onNext, totalItems, label = "rows") => {
    if (totalPages <= 1) return null;
    const start = totalItems === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
    const end = Math.min(page * PAGE_SIZE, totalItems);
    return (
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 12, fontSize: 13, color: "#475569", padding: "12px", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
        <div style={{ fontWeight: 600, color: "#0f172a" }}>
          Total: <span style={{ fontWeight: 700, color: "#1e40af" }}>{totalItems}</span> {label} | Pages: <span style={{ fontWeight: 700, color: "#1e40af" }}>{totalPages}</span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button type="button" onClick={onPrev} disabled={page <= 1} style={{ ...btnAction, background: page <= 1 ? "#cbd5e1" : "#64748b", color: page <= 1 ? "#64748b" : "#fff", cursor: page <= 1 ? "not-allowed" : "pointer", padding: "6px 12px" }}>
                  ← Prev
          </button>
          <div style={{ alignSelf: "center", padding: "0 12px", fontWeight: 700, color: "#0f172a", whiteSpace: "nowrap", background: "#fff", border: "1px solid #cbd5e1", borderRadius: "6px", padding: "6px 12px" }}>
            Showing {totalItems === 0 ? 0 : `${start}-${end}`} | Page {page} / {totalPages}
          </div>
          <button type="button" onClick={onNext} disabled={page >= totalPages} style={{ ...btnAction, background: page >= totalPages ? "#cbd5e1" : "#0f766e", color: page >= totalPages ? "#64748b" : "#fff", cursor: page >= totalPages ? "not-allowed" : "pointer", padding: "6px 12px" }}>
                  Next →
          </button>
        </div>
      </div>
    );
  };
  const saleFollowupStatusMeta = {
    all: { label: "All Bills", bg: "#0f172a", color: "#fff" },
    payment_done: { label: "Payment Done", bg: "#dcfce7", color: "#166534" },
    unloading_pending: { label: "Unloading Pending", bg: "#fef3c7", color: "#92400e" },
    pending: { label: "Payment Pending", bg: "#dbeafe", color: "#1d4ed8" },
  };
  const purchaseBillRows = activeReport === "purchase-party-ledger"
    ? displayReportData.filter((row) => row.row_type === "entry" && row.voucher_type === "Purchase")
    : [];
  const selectedBill = purchaseBillRows.find((row) => String(row.purchase_id || row.voucher_no) === String(selectedLedgerBillId)) || purchaseBillRows[0] || null;
  const saleBillRows = activeReport === "sale-party-ledger"
    ? displayReportData.filter((row) => row.row_type === "entry" && row.voucher_type === "Sale")
    : [];
  const saleJourneyRows = activeReport === "sale-journey"
    ? (Array.isArray(reportData) ? reportData : [])
    : [];
  const selectedSaleBill = saleBillRows.find((row) => String(row.sale_id || row.voucher_no) === String(selectedSaleLedgerBillId)) || saleBillRows[0] || null;
  const selectedSaleJourneySeed = activeReport === "sale-journey" ? (saleJourneyRows[0] || null) : selectedSaleBill;
  const selectedSaleJourneyKey = String(selectedSaleJourneySeed?.journey_token || selectedSaleJourneySeed?.journey_id || selectedSaleJourneySeed?.journey_group_no || "").trim();
  const selectedSaleJourneyRows = activeReport === "sale-journey"
    ? (selectedSaleJourneyKey
      ? saleJourneyRows.filter((row) => String(row.journey_token || row.journey_id || row.journey_group_no || "") === selectedSaleJourneyKey)
      : saleJourneyRows)
    : (selectedSaleJourneyKey
      ? saleBillRows.filter((row) => String(row.journey_token || row.journey_id || row.journey_group_no || "") === selectedSaleJourneyKey)
      : selectedSaleBill
        ? saleBillRows.filter((row) => String(row.lorry_no || "") === String(selectedSaleBill.lorry_no || "") && String(row.date || "") === String(selectedSaleBill.date || ""))
        : []);
  const selectedSaleJourneyTotalQty = selectedSaleJourneyRows.reduce((sum, row) => sum + toNumber(row.quantity || row.total_quantity || row.unloading_qty || 0), 0);
  const selectedSaleJourneyTotalAmount = selectedSaleJourneyRows.reduce((sum, row) => sum + toNumber(row.amount || row.total_amount || row.net_receivable_amount || 0), 0);
  const selectedSaleJourneyBalanceQty = Math.max(
    toNumber(selectedSaleBill?.total_quantity || selectedSaleBill?.quantity || selectedSaleBill?.unloading_qty || 0) - selectedSaleJourneyTotalQty,
    0
  );

  const getAccountDetails = (item) => {
    const accountId = String(item.company_account_id || item.account_id || item.companyAccountId || "");
    return companyAccounts.find((account) => String(account.id || account._id) === accountId) || {};
  };

  const getLedgerPartyDetails = (row, ledgerType = activeReport) => {
    if (row.row_type === "closing") return { name: row.party_name || row.farmer_name || "-", address: "", mobile: "", email: "", gst: "", pan: "" };
    if (ledgerType === "purchase-party-ledger") {
      const farmerId = String(row.farmer_id || "");
      const farmer = farmers.find((item) => String(item.id || item._id) === farmerId) || {};
      return {
        name: row.farmer_name || farmer.name || getFarmerName(row) || "-",
        address: row.farmer_address || farmer.address || "",
        village: row.farmer_village || farmer.village || "",
        city: row.farmer_city || farmer.city || "",
        district: row.farmer_district || farmer.district || "",
        state: row.farmer_state || farmer.state || "",
        pincode: row.farmer_pincode || farmer.pincode || "",
        mobile: row.farmer_mobile || farmer.mobile || "",
        email: row.farmer_email || farmer.email || "",
        gst: row.farmer_gst || farmer.gst_no || farmer.gst || "",
        pan: row.farmer_pan || farmer.pan_no || farmer.pan || "",
      };
    }
    const buyerId = String(row.buyer_id || row.company_id || "");
    const buyer = buyerNames.find((item) => String(item.id || item._id) === buyerId) || {};
    return {
      name: row.party_name || row.buyer_name || row.company_name || buyer.name || "-",
      address: row.buyer_address || row.company_address || buyer.address || buyer.location || "",
      village: row.buyer_village || buyer.village || "",
      city: row.buyer_city || buyer.city || "",
      district: row.buyer_district || buyer.district || "",
      state: row.buyer_state || buyer.state || "",
      pincode: row.buyer_pincode || buyer.pincode || "",
      mobile: row.buyer_mobile || row.company_mobile || buyer.mobile || "",
      email: row.buyer_email || row.company_email || buyer.email || "",
      gst: row.buyer_gst || row.company_gst || buyer.gst_no || buyer.gst || "",
      pan: row.buyer_pan || row.company_pan || buyer.pan_no || buyer.pan || "",
    };
  };

  const getLedgerAccountDetails = (row) => {
    const account = getAccountDetails(row);
    return {
      name: getAccountName(row),
      address: row.company_account_address || row.account_address || account.address || "",
      city: row.company_account_city || account.city || "",
      district: row.company_account_district || account.district || "",
      state: row.company_account_state || account.state || "",
      pincode: row.company_account_pincode || account.pincode || "",
      mobile: row.company_account_mobile || row.account_mobile || account.mobile || "",
      email: row.company_account_email || row.account_email || account.email || "",
      gst: row.company_account_gst || row.account_gst || account.gst_no || account.gst || "",
      pan: row.company_account_pan || row.account_pan || account.pan_no || account.pan || "",
    };
  };

  const formatLedgerContact = ({ address, mobile, email, gst, pan }) =>
    [
      address ? `Address: ${address}` : "",
      mobile ? `Phone: ${mobile}` : "",
      email ? `Mail: ${email}` : "",
      gst ? `GST: ${gst}` : "",
      pan ? `PAN: ${pan}` : "",
    ].filter(Boolean).join(" | ") || "-";

  const buildLedgerPdf = (ledgerType) => {
    const isPurchaseLedger = ledgerType === "purchase-party-ledger";
    const isSaleLedger = ledgerType === "sale-party-ledger";
    const title = isSaleLedger ? "Sale Party Ledger" : "Purchase Party Ledger";
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const left = 9;
    const right = 9;
    const usableWidth = pageWidth - left - right;
    const allRows = Array.isArray(displayReportData) ? displayReportData : [];
    const entryRows = allRows.filter((row) => row.row_type !== "closing");
    const firstEntry = entryRows[0] || {};
    const reportParty = getLedgerPartyDetails(firstEntry, ledgerType);
    const reportAccount = getLedgerAccountDetails(firstEntry);

    const teal = [15, 118, 110];
    const tealDark = [13, 83, 78];
    const blue = [37, 99, 235];
    const ink = [15, 23, 42];
    const muted = [71, 85, 105];
    const border = [220, 228, 236];
    const soft = [247, 250, 252];
    const deductionBg = [255, 247, 237];
    const deductionText = [154, 52, 18];
    const closingBg = [236, 253, 245];

    const joinAddress = (details) => [
      details.address,
      details.village,
      details.city,
      details.district,
      details.state,
      details.pincode,
    ].map((v) => String(v || "").trim()).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ");

    const accountAddress = joinAddress(reportAccount);
    const partyAddress = joinAddress(reportParty);

    const detailLines = (details, address) => [
      address ? `Address: ${address}` : "",
      details.mobile ? `Phone: ${details.mobile}` : "",
      details.email ? `Email: ${details.email}` : "",
      details.gst ? `GST: ${details.gst}` : "",
      details.pan ? `PAN: ${details.pan}` : "",
    ].filter(Boolean);

    const drawInfoCard = (x, y, w, label, details, address, accent) => {
      const lines = detailLines(details, address);
      const h = Math.max(24, 15 + Math.min(lines.length, 3) * 4.2);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...border);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, y, w, h, 2.5, 2.5, "FD");
      doc.setFillColor(...accent);
      doc.roundedRect(x, y, 2.2, h, 1.1, 1.1, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.3);
      doc.setTextColor(...accent);
      doc.text(label.toUpperCase(), x + 6, y + 5.5);
      doc.setFontSize(9.2);
      doc.setTextColor(...ink);
      doc.text(String(details.name || "-").slice(0, 85), x + 6, y + 10.5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(5.9);
      doc.setTextColor(...muted);
      const wrapped = [];
      lines.slice(0, 3).forEach((line) => {
        const pieces = doc.splitTextToSize(line, w - 12);
        wrapped.push(...pieces.slice(0, 2));
      });
      doc.text(wrapped.slice(0, 4), x + 6, y + 15, { lineHeightFactor: 1.12 });
      return y + h;
    };

    // Premium report header.
    doc.setFillColor(...tealDark);
    doc.rect(0, 0, pageWidth, 10, "F");
    doc.setFillColor(...teal);
    doc.rect(0, 7.5, pageWidth, 2.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(255, 255, 255);
    doc.text(title, left, 6.6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.setTextColor(220, 245, 242);
    doc.text("WAREHOUSE TRADING - ACCOUNTING REPORT", pageWidth - right, 6.3, { align: "right" });

    let y = 17;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...ink);
    doc.text(isPurchaseLedger ? "Party & Account Information" : "Party & Account Information", left, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.1);
    doc.setTextColor(...muted);
    doc.text(`Generated ${formatLedgerDate(new Date().toISOString().slice(0, 10))}`, pageWidth - right, y, { align: "right" });
    y += 3;

    if (isPurchaseLedger) {
      const accountBottom = drawInfoCard(left, y, usableWidth, "Account Details", reportAccount, accountAddress, teal);
      const partyBottom = drawInfoCard(left, accountBottom + 2.5, usableWidth, "Farmer Details", reportParty, partyAddress, blue);
      y = partyBottom + 4;
    } else {
      const gap = 4;
      const cardW = (usableWidth - gap) / 2;
      const accountBottom = drawInfoCard(left, y, cardW, "Account Details", reportAccount, accountAddress, teal);
      const partyBottom = drawInfoCard(left + cardW + gap, y, cardW, "Party Details", reportParty, partyAddress, blue);
      y = Math.max(accountBottom, partyBottom) + 4;
    }

    const totalDebit = entryRows.reduce((sum, row) => sum + toNumber(row.debit || 0), 0);
    const totalCredit = entryRows.reduce((sum, row) => sum + toNumber(row.credit || 0), 0);
    const closingBalance = Number((totalDebit - totalCredit).toFixed(2));
    const closingSide = closingBalance >= 0 ? "DR" : "CR";
    const closingAmount = Math.abs(closingBalance);

    // Four compact KPI cards.
    const cards = [
      ["ENTRIES", String(entryRows.length), teal],
      ["TOTAL DEBIT", `Rs.${formatMoney(totalDebit)}`, blue],
      ["TOTAL CREDIT", `Rs.${formatMoney(totalCredit)}`, teal],
      ["CLOSING DUE", `${closingSide}  Rs.${formatMoney(closingAmount)}`, [220, 38, 38]],
    ];
    const gap = 3;
    const cardW = (usableWidth - gap * 3) / 4;
    cards.forEach(([label, value, accent], i) => {
      const x = left + i * (cardW + gap);
      doc.setFillColor(...soft);
      doc.setDrawColor(...border);
      doc.roundedRect(x, y, cardW, 16, 2.2, 2.2, "FD");
      doc.setFillColor(...accent);
      doc.roundedRect(x, y, 1.8, 16, 0.9, 0.9, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.7);
      doc.setTextColor(...muted);
      doc.text(label, x + 5, y + 5.2);
      doc.setFontSize(8.1);
      doc.setTextColor(...ink);
      doc.text(String(value), x + 5, y + 11.6);
    });
    y += 20;

    const columns = isSaleLedger
      ? ["Date", "Type", "Voucher No", "Adjustment & Details", "Particulars", "Due Date", "Due Days", "Overdue", "Dr", "Cr", "Balance"]
      : ["Date", "Type", "Voucher No", "Particulars", "Journal / Deduction Details", "Warehouse", "Due Date", "Due Days", "Overdue", "Dr", "Cr", "Balance"];

    const body = entryRows.map((row) => {
      if (isSaleLedger) {
        const saleDetails = [
          `Qty: ${formatDecimal4(row.quantity || row.unloading_qty || 0)}`,
          `Rate: ${formatMoney(row.rate || 0)}`,
          `Lorry: ${row.lorry_no || row.reference_id || "-"}`,
        ].join("\n");
        return [
          formatLedgerDate(row.date), row.voucher_type || "-", row.voucher_no || "-", saleDetails,
          row.particulars || row.adjustment_details || row.description || "-",
          formatLedgerDate(row.due_date || row.unloading_date || ""), row.due_days ?? "", row.days_overdue ?? "",
          formatMoney(row.debit || 0), formatMoney(row.credit || 0), formatMoney(Math.abs(row.balance || 0)),
        ];
      }
      return [
        formatLedgerDate(row.date), row.voucher_type || "-", row.voucher_no || "-", row.particulars || "-",
        row.adjustment_details || "-", getWarehouseName(row), formatLedgerDate(row.due_date || row.unloading_date || ""),
        row.due_days ?? "", row.days_overdue ?? "", formatMoney(row.debit || 0), formatMoney(row.credit || 0),
        formatMoney(Math.abs(row.balance || 0)),
      ];
    });

    // Always one final closing row. It is deliberately not mixed into the data rows.
    body.push([
      "", `Closing (${closingSide})`, "", "", "", "", "", "", "",
      formatMoney(totalDebit), formatMoney(totalCredit), formatMoney(closingAmount),
    ]);

    const purchaseWidths = [17, 17, 24, 38, 42, 29, 18, 12, 15, 20, 20, 23];
    const saleWidths = [17, 17, 24, 39, 40, 19, 13, 14, 21, 21, 24];
    const widths = isSaleLedger ? saleWidths : purchaseWidths;

    autoTable(doc, {
      startY: y,
      margin: { left, right, bottom: 13 },
      tableWidth: usableWidth,
      theme: "plain",
      head: [columns],
      body,
      columnStyles: Object.fromEntries(widths.map((w, i) => [i, { cellWidth: w }])),
      styles: {
        font: "helvetica",
        fontSize: 6.0,
        cellPadding: { top: 1.55, right: 1.4, bottom: 1.55, left: 1.4 },
        overflow: "linebreak",
        valign: "middle",
        textColor: ink,
        lineWidth: 0,
      },
      headStyles: {
        fillColor: teal,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 5.9,
        cellPadding: { top: 2.2, right: 1.4, bottom: 2.2, left: 1.4 },
      },
      alternateRowStyles: { fillColor: [250, 252, 253] },
      didParseCell: (data) => {
        if (data.section !== "body") return;
        const row = entryRows[data.row.index];
        const isClosing = data.row.index === body.length - 1;
        if (isClosing) {
          data.cell.styles.fillColor = closingBg;
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.textColor = ink;
        } else if (row?.row_type === "deduction") {
          data.cell.styles.fillColor = deductionBg;
          data.cell.styles.textColor = deductionText;
          data.cell.styles.fontStyle = "bold";
        }
        const amountStart = isSaleLedger ? 8 : 9;
        if (data.column.index >= amountStart) data.cell.styles.halign = "right";
      },
      didDrawCell: (data) => {
        if (data.section !== "body") return;
        const isClosing = data.row.index === body.length - 1;
        doc.setDrawColor(...(isClosing ? [187, 220, 211] : border));
        doc.setLineWidth(isClosing ? 0.35 : 0.12);
        if (data.row.index < body.length - 1 || isClosing) {
          doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
        }
      },
      didDrawPage: (data) => {
        doc.setFillColor(...tealDark);
        doc.rect(0, pageHeight - 8, pageWidth, 8, "F");
        doc.setFont("helvetica", "normal");
        doc.setFontSize(5.8);
        doc.setTextColor(225, 245, 242);
      doc.text(`Warehouse Trading - ${title}`, left, pageHeight - 3.1);
        doc.text(`Page ${data.pageNumber} / ${doc.internal.getNumberOfPages()}`, pageWidth - right, pageHeight - 3.1, { align: "right" });
      },
    });

    return { doc, title };
  };

  const downloadProfitLoss = async (format = profitLossDownloadType) => {
    if (activeReport !== "profit-loss") return;
    const exportType = format === "pdf" ? "pdf" : "xlsx";
    try {
      const params = {
        mode: reportFilters.profit_loss_mode || "direct",
        export: exportType,
      };
      if (reportFilters.profit_from_date) params.from_date = reportFilters.profit_from_date;
      if (reportFilters.profit_to_date) params.to_date = reportFilters.profit_to_date;
      if (reportFilters.profit_location_id) params.buyer_id = reportFilters.profit_location_id;
      if (reportFilters.profit_employee_id) params.consignee_id = reportFilters.profit_employee_id;
      if (reportFilters.profit_farmer_id) params.farmer_id = reportFilters.profit_farmer_id;
      const search = String(globalSearch || "").trim();
      if (search) params.search = search;
      const response = await API.get("/api/wh-vouchers/report/profit-loss", { params, responseType: "blob" });
      const url = window.URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `warehouse_profit_loss_${new Date().toISOString().slice(0, 10)}.${exportType}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.error || `Failed to download Profit/Loss ${exportType.toUpperCase()}`);
    }
  };

  const downloadLedgerPdf = (ledgerType = activeReport) => {
    if ((ledgerType !== "purchase-party-ledger" && ledgerType !== "sale-party-ledger") || !displayReportData.length) {
      alert("No ledger data available");
      return;
    }
    const { doc } = buildLedgerPdf(ledgerType);
    doc.save(`${ledgerType}-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const downloadPurchaseLedgerPdf = () => downloadLedgerPdf("purchase-party-ledger");
  const downloadSaleLedgerPdf = () => downloadLedgerPdf("sale-party-ledger");

  const shareLedgerWhatsapp = async (ledgerType = activeReport) => {
    if ((ledgerType !== "purchase-party-ledger" && ledgerType !== "sale-party-ledger") || !displayReportData.length) {
      alert("No ledger data available");
      return;
    }
    const title = ledgerType === "sale-party-ledger" ? "Sale Party Ledger" : "Purchase Party Ledger";
    const closingRows = displayReportData.filter((row) => row.row_type === "closing");
    const summary = closingRows
      .map((row) => {
        if (ledgerType === "purchase-party-ledger") {
          return `Closing Balance: ${row.closing_side} ${formatMoney(Math.abs(row.balance || 0))}`;
        }
        const party = getLedgerPartyDetails(row, ledgerType);
        const account = getLedgerAccountDetails(row);
        return `${party.name} | ${account.name}: ${row.closing_side} ${formatMoney(Math.abs(row.balance || 0))}`;
      })
      .join("\n");
    const detailLines = displayReportData
      .filter((row) => row.row_type !== "closing")
      .slice(0, 20)
      .map((row) => {
        if (ledgerType === "purchase-party-ledger") {
          const party = getLedgerPartyDetails(row, ledgerType);
          const account = getLedgerAccountDetails(row);
          return [
            `${formatLedgerDate(row.date)} ${row.voucher_no || ""} ${row.voucher_type || ""}`,
            `Account: ${account.name || "-"}`,
            `Account Address: ${account.address || "-"}`,
            `Farmer: ${party.name || "-"}`,
            `Farmer Address: ${party.address || "-"}`,
            `Warehouse: ${getWarehouseName(row)}`,
            `Adjustment: ${row.adjustment_details || row.particulars || "-"}`,
            `Dr ${formatMoney(row.debit || 0)} Cr ${formatMoney(row.credit || 0)} Bal ${formatMoney(Math.abs(row.balance || 0))}`,
          ].join("\n");
        }
        const party = getLedgerPartyDetails(row, ledgerType);
        const account = getLedgerAccountDetails(row);
        return [
          `${formatLedgerDate(row.date)} ${row.voucher_no || ""} ${row.voucher_type || ""}`,
          `${party.name} (${formatLedgerContact(party)})`,
          `Account: ${account.name} (${formatLedgerContact(account)})`,
          `Dr ${formatMoney(row.debit || 0)} Cr ${formatMoney(row.credit || 0)} Bal ${formatMoney(Math.abs(row.balance || 0))}`,
        ].join("\n");
      })
      .join("\n\n");
    const firstEntryForShare = (displayReportData || []).find((row) => row.row_type !== "closing") || {};
    const shareParty = getLedgerPartyDetails(firstEntryForShare, ledgerType);
    const shareAccount = getLedgerAccountDetails(firstEntryForShare);
    const headerDetails = [
      `Account: ${shareAccount.name || "-"}`,
      `Account Address: ${shareAccount.address || "-"}`,
      `Farmer: ${shareParty.name || "-"}`,
      `Farmer Address: ${shareParty.address || "-"}`,
    ].join("\n");
    const message = `${title}\n\n${headerDetails}\n\nSummary\n${summary || "No closing rows"}\n\nDetails\n${detailLines || "No ledger rows"}`;

    const { doc } = buildLedgerPdf(ledgerType);
    const fileName = `${ledgerType}-${new Date().toISOString().slice(0, 10)}.pdf`;
    const pdfBlob = doc.output("blob");
    const pdfFile = new File([pdfBlob], fileName, { type: "application/pdf" });
    if (navigator.canShare?.({ files: [pdfFile] })) {
      await navigator.share({ title, text: message, files: [pdfFile] });
      return;
    }

    doc.save(fileName);
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank");
  };

  const sharePurchaseLedgerWhatsapp = () => shareLedgerWhatsapp("purchase-party-ledger");
  const shareSaleLedgerWhatsapp = () => shareLedgerWhatsapp("sale-party-ledger");

  const stockPurchaseRows = useMemo(() => stockDrilldown?.item?.purchase_details || [], [stockDrilldown]);
  const stockSaleRows = useMemo(() => stockDrilldown?.item?.sale_details || [], [stockDrilldown]);
  const stockDrilldownAllRows = useMemo(() => {
    if (!stockDrilldown?.item) return [];

    const rows = [
      ...stockPurchaseRows.map((row) => ({
        ...row,
        type: "Purchase",
        inward_qty: toNumber(row.qty),
        outward_qty: 0,
        inward_rate: toNumber(row.rate),
        outward_rate: 0,
        inward_amount: toNumber(row.amount),
        outward_amount: 0,
      })),
      ...stockSaleRows.map((row) => ({
        ...row,
        type: row.movement_type || "Sale",
        inward_qty: 0,
        outward_qty: toNumber(row.qty),
        inward_rate: 0,
        outward_rate: toNumber(row.rate),
        inward_amount: 0,
        outward_amount: toNumber(row.amount),
      })),
    ].sort((a, b) => {
      const dateCmp = String(a.date || "").localeCompare(String(b.date || ""));
      if (dateCmp) return dateCmp;
      const typeCmp = a.type === b.type ? 0 : a.type === "Purchase" ? -1 : 1;
      if (typeCmp) return typeCmp;
      return String(a.voucher_no || "").localeCompare(String(b.voucher_no || ""));
    });

    let runningQty = 0;
    let runningPurchaseQty = 0;
    let runningPurchaseAmount = 0;
    return rows.map((row) => {
      runningQty += toNumber(row.inward_qty) - toNumber(row.outward_qty);
      runningPurchaseQty += toNumber(row.inward_qty);
      runningPurchaseAmount += toNumber(row.inward_amount);
      const avgRate = runningPurchaseQty > 0 ? runningPurchaseAmount / runningPurchaseQty : 0;
      return {
        ...row,
        balance_qty: Number(runningQty.toFixed(4)),
        day_avg_rate: Number(avgRate.toFixed(2)),
        stock_value: Number((runningQty * avgRate).toFixed(2)),
      };
    });
  }, [stockDrilldown, stockPurchaseRows, stockSaleRows]);

  const stockDrilldownRows = stockDrilldownAllRows.filter((row) => {
    if (stockDrilldown?.mode === "purchase" && row.type !== "Purchase") return false;
    if (stockDrilldown?.mode === "sale" && row.type !== "Sale") return false;
    const date = String(row.date || "").slice(0, 10);
    if (stockDrilldownFromDate && date < stockDrilldownFromDate) return false;
    if (stockDrilldownToDate && date > stockDrilldownToDate) return false;
    return true;
  });

  const stockDrilldownTotals = stockDrilldownRows.reduce(
    (acc, row) => {
      acc.inward_qty += toNumber(row.inward_qty);
      acc.outward_qty += toNumber(row.outward_qty);
      acc.inward_amount += toNumber(row.inward_amount);
      acc.outward_amount += toNumber(row.outward_amount);
      acc.balance_qty = toNumber(row.balance_qty);
      acc.avg_rate = toNumber(row.day_avg_rate);
      acc.stock_value = toNumber(row.stock_value);
      return acc;
    },
    { inward_qty: 0, outward_qty: 0, inward_amount: 0, outward_amount: 0, balance_qty: 0, avg_rate: 0, stock_value: 0 }
  );

  const stockDrilldownTitle =
    stockDrilldown?.mode === "purchase"
      ? "Purchase Qty / Inward Details"
      : stockDrilldown?.mode === "sale"
        ? "Sale Qty / Outward Details"
        : "Stock Qty Full Details";
  const isStockDrilldownPurchase = stockDrilldown?.mode === "purchase";
  const isStockDrilldownSale = stockDrilldown?.mode === "sale";
  const isStockDrilldownCombined = !isStockDrilldownPurchase && !isStockDrilldownSale;

  const downloadStockDrilldownPdf = () => {
    if (!stockDrilldown) return;
    const doc = new jsPDF({ orientation: "landscape" });
    const title = stockDrilldownTitle;
    const subtitle = `${getWarehouseName(stockDrilldown.item)} | ${getAccountName(stockDrilldown.item)} | ${getProductName(stockDrilldown.item)}`;
    doc.setFontSize(14);
    doc.text(title, 14, 14);
    doc.setFontSize(9);
    doc.text(subtitle, 14, 20);
    const filterText = [
      stockDrilldownFromDate ? `From: ${formatLedgerDate(stockDrilldownFromDate)}` : "",
      stockDrilldownToDate ? `To: ${formatLedgerDate(stockDrilldownToDate)}` : "",
    ].filter(Boolean).join("  ");
    if (filterText) doc.text(filterText, 14, 26);

    const headRow = [
      "Date",
      "Type",
      "Voucher No",
      "Party",
      ...(isStockDrilldownSale ? [] : ["Inward Qty", "In Rate", "In Value"]),
      ...(isStockDrilldownPurchase ? [] : ["Outward Qty", "Out Rate", "Out Value"]),
      isStockDrilldownCombined ? "Stock Qty" : "Balance Qty",
      "Purchase Avg Rate",
      "Stock Value",
    ];
    const bodyRows = stockDrilldownRows.map((row) => [
      formatLedgerDate(row.date),
      row.type,
      row.voucher_no || "-",
      row.party_name || "-",
      ...(isStockDrilldownSale ? [] : [
        row.inward_qty ? formatDecimal4(row.inward_qty) : "",
        row.inward_rate ? formatMoney(row.inward_rate) : "",
        row.inward_amount ? formatMoney(row.inward_amount) : "",
      ]),
      ...(isStockDrilldownPurchase ? [] : [
        row.outward_qty ? formatDecimal4(row.outward_qty) : "",
        row.outward_rate ? formatMoney(row.outward_rate) : "",
        row.outward_amount ? formatMoney(row.outward_amount) : "",
      ]),
      formatDecimal4(row.balance_qty),
      formatMoney(row.day_avg_rate),
      formatMoney(row.stock_value),
    ]);
    const footRow = [
      "Total",
      "",
      "",
      "",
      ...(isStockDrilldownSale ? [] : [
        formatDecimal4(stockDrilldownTotals.inward_qty),
        "",
        formatMoney(stockDrilldownTotals.inward_amount),
      ]),
      ...(isStockDrilldownPurchase ? [] : [
        formatDecimal4(stockDrilldownTotals.outward_qty),
        "",
        formatMoney(stockDrilldownTotals.outward_amount),
      ]),
      formatDecimal4(stockDrilldownTotals.balance_qty),
      formatMoney(stockDrilldownTotals.avg_rate),
      formatMoney(stockDrilldownTotals.stock_value),
    ];

    autoTable(doc, {
      startY: filterText ? 31 : 26,
      styles: { fontSize: 7, cellPadding: 1.8, overflow: "linebreak" },
      headStyles: { fillColor: [8, 122, 115], textColor: 255 },
      footStyles: { fillColor: [239, 246, 255], textColor: 15, fontStyle: "bold" },
      head: [headRow],
      body: bodyRows,
      foot: [footRow],
      columnStyles: {
        3: { cellWidth: 42 },
      },
    });
    doc.save(`stock-qty-details-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <>
      <style>{paymentResponsiveCss}</style>
      <div ref={arrowNavRootRef} className="warehouse-trading-page" style={{ fontFamily: "Segoe UI, Arial, sans-serif", padding: "16px" }}>
      <style>{`
  .warehouse-trading-page { max-width: 100%; box-sizing: border-box; }
  .payment-mobile-shell { width: 100%; margin: 0 auto 14px; box-sizing: border-box; }
  @media (max-width: 820px) {
    .warehouse-trading-page { padding: 8px !important; }
    .payment-mobile-shell { width: 100%; padding: 11px !important; border-radius: 12px !important; }
    .payment-financial-summary { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
    .payment-selector-grid { grid-template-columns: 1fr !important; }
    .payment-entry-row { grid-template-columns: 1fr !important; }
    .payment-adjustment-action { justify-content: flex-start; }
  }
  @media (max-width: 480px) {
    .payment-financial-summary { grid-template-columns: 1fr 1fr !important; }
    .payment-stat-value { font-size: 11.5px !important; }
    .payment-selected-bar { display: grid !important; grid-template-columns: 1fr !important; }
  }
`}</style>
      <WarehouseTradingHeader
        activeTab={activeTab}
        activeTabStyle={activeTabStyle}
        globalSearch={globalSearch}
        onGlobalSearchChange={setGlobalSearch}
        showMobileTradingTabs={showMobileTradingTabs}
        onToggleTradingTabs={() => setShowMobileTradingTabs((prev) => !prev)}
        onShowVouchers={() => {
          setActiveTab("vouchers");
        }}
        onShowReports={() => {
          setActiveTab("reports");
        }}
        subtitleStyle={subtitleStyle}
        tabRow={tabRow}
        tabStyle={tabStyle}
        titleStyle={titleStyle}
      />

      {activeTab === "vouchers" ? (
        <div ref={voucherPanelRef}>
          <WarehouseVoucherPanel
            navigate={navigate}
            user={user}
            isPurchaseVoucher={isPurchaseVoucher}
            isPaymentVoucher={isPaymentVoucher}
            isReceiptVoucher={isReceiptVoucher}
            activeVoucherType={activeVoucherType}
            allowedVoucherTypes={allowedVoucherTypes}
            activeVoucherButtonStyle={activeVoucherButtonStyle}
            voucherButtonStyle={voucherButtonStyle}
            voucherTypeRow={voucherTypeRow}
            card={card}
            btnAction={btnAction}
            importingSale={importingSale}
            importingPurchase={importingPurchase}
            importingPayment={importingPayment}
            importingReceipt={importingReceipt}
            onDownloadSaleTemplate={downloadSaleImportTemplate}
            onDownloadPurchaseTemplate={downloadPurchaseImportTemplate}
            onDownloadPaymentTemplate={downloadPaymentImportTemplate}
            onDownloadReceiptTemplate={downloadReceiptImportTemplate}
            onImportSale={handleSaleExcelImport}
            onImportPurchase={handlePurchaseExcelImport}
            onImportPayment={handlePaymentExcelImport}
            onImportReceipt={handleReceiptExcelImport}
            onChangeActiveVoucherType={setActiveVoucherType}
            editId={editId}
          >
            <form onSubmit={handleSubmit} onKeyDown={handleFormKeyDown}>
              {isPurchaseVoucher ? (
                <div className="purchase-voucher-mobile-form" style={erpShell}>
                  <div className="purchase-voucher-titlebar" style={erpTitleBar}>
                    <div className="purchase-voucher-title-left" style={erpTitleLeft}>
                      <span className="purchase-voucher-doc-icon" style={erpDocIcon}>P</span>
                      <span className="purchase-voucher-title" style={erpTitleText}>Purchase</span>
                    </div>
                    <div className="purchase-voucher-meta" style={erpMetaLine}>
                      <span>Subdocument : <strong>Purchase</strong></span>
                      <span>Type : <strong>{editId ? "Regular [ Edit ]" : "Regular [ New ]"}</strong></span>
                      <span>Location</span>
                      <input value={selectedLocationName || ""} readOnly style={{ ...erpInput, width: 120 }} />
                    </div>
                  </div>

                  <div className="purchase-voucher-top-grid" style={erpTopGrid}>
                    <div className="purchase-voucher-panel" style={erpPanelWide}>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>Name</label>
                        <select name="farmer_id" value={formData.farmer_id} onChange={handleChange} style={{ ...erpInput, ...erpFocusInput }}>
                          <option value="">Select Party</option>
                          {farmers.map((f) => (
                            <option key={f.id || f._id} value={f.id || f._id}>{f.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>Account</label>
                        {renderAccountSelect(erpInput)}
                      </div>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>Consignee</label>
                        <select name="consignee_id" value={formData.consignee_id} onChange={handleChange} style={erpInput}>
                          <option value="">Select Consignee</option>
                          {consignees.map((c) => (
                            <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>GSTIN</label>
                        <input value={selectedConsignee?.gst_no || selectedFarmerGst} readOnly style={erpInput} />
                        <label style={{ ...erpLabel, width: 42, textAlign: "right" }}>State</label>
                        <input value={selectedConsignee?.state || selectedFarmerState} readOnly style={{ ...erpInput, width: 90 }} />
                      </div>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>PAN No.</label>
                        <input value={selectedConsignee?.pan_no || selectedFarmerPan} readOnly style={erpInput} />
                        <label style={{ ...erpLabel, width: 50, textAlign: "right" }}>Mobile</label>
                        <input value={selectedConsignee?.mobile || selectedFarmerMobile} readOnly style={{ ...erpInput, width: 110 }} />
                      </div>
                    </div>

                    <div className="purchase-voucher-panel" style={erpPanelWide}>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>Warehouse Name</label>
                        <select name="warehouse_id" value={formData.warehouse_id} onChange={handleChange} style={erpInput}>
                          <option value="">Select Warehouse</option>
                          {warehouses.map((w) => (
                            <option key={w.id || w._id} value={w.id || w._id}>{w.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>Employee Name</label>
                        <select name="employee_id" value={formData.employee_id} onChange={handleChange} style={erpInput}>
                          <option value="">Select Employee</option>
                          {employees.map((e) => (
                            <option key={e.id || e._id} value={e.id || e._id}>{e.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>Employee Mobile</label>
                        <input value={selectedEmployeeMobile} readOnly style={erpInput} />
                      </div>
                    </div>

                    <div className="purchase-voucher-panel purchase-voucher-doc-panel" style={erpDocPanel}>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>Number</label>
                        <input name="voucher_no" value={formData.voucher_no} onChange={handleChange} placeholder="Voucher No *" style={erpInput} required />
                      </div>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>Date</label>
                        <input name="date" type="date" value={formData.date} onChange={handleChange} style={erpInput} required />
                      </div>
                      <div className="purchase-voucher-row" style={erpRow}>
                        <label style={erpLabel}>R. S. T No</label>
                        <input name="reference_id" value={formData.reference_id} onChange={handleChange} placeholder="R. S. T No" style={erpInput} />
                      </div>
                    </div>
                  </div>

                  <div className="purchase-voucher-section-label" style={erpSectionLabel}>GOODS PURCHASE DETAILS</div>
                  <div className="purchase-voucher-table-wrap" style={erpGridWrap}>
                    <table style={erpItemsTable}>
                      <thead>
                        <tr>
                          <th style={{ ...erpTh, width: 54 }}>S.L No</th>
                          <th style={{ ...erpTh, minWidth: 250 }}>Product</th>
                          <th style={erpTh}>Packet</th>
                          <th style={erpTh}>Gross Wt</th>
                          <th style={erpTh}>Tare Wt</th>
                          <th style={erpTh}>New Wt</th>
                          <th style={erpTh}>Dhalta</th>
                          {purchaseDeductionFields.map((field) => (
                            <th key={field.key} style={erpTh}>{field.label}</th>
                          ))}
                          <th style={erpTh}>Net Qty (Auto)</th>
                          <th style={erpTh}>Rate</th>
                          <th style={erpTh}>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td style={{ ...erpTd, textAlign: "center", fontWeight: 700 }}>1</td>
                          <td style={erpTd}>
                            <select name="product_id" value={formData.product_id} onChange={handleChange} style={erpCellInput}>
                              <option value="">Select Product</option>
                              {products.map((p) => (
                                <option key={p.id || p._id} value={p.id || p._id}>{p.name}</option>
                              ))}
                            </select>
                          </td>
                          <td style={erpTd}><input name="packet" type="number" step="0.0001" value={formData.packet} onChange={handleChange} style={erpCellInput} /></td>
                          <td style={erpTd}><input name="gross_weight" type="number" step="0.0001" value={formData.gross_weight} onChange={handleChange} style={erpCellInput} /></td>
                          <td style={erpTd}><input name="tare_weight" type="number" step="0.0001" value={formData.tare_weight} onChange={handleChange} style={erpCellInput} /></td>
                          <td style={erpTd}><input value={formatDecimal4(safePurchaseNewWeight)} readOnly style={{ ...erpCellInput, ...erpReadOnlyCell }} /></td>
                          <td style={erpTd}><input name="dhalta" type="number" step="0.0001" value={formData.dhalta} onChange={handleChange} style={erpCellInput} /></td>
                          {purchaseDeductionFields.map((field) => (
                            <td key={field.key} style={erpTd}>
                              <input name={field.key} type="number" step="0.0001" value={formData[field.key]} onChange={handleChange} style={erpCellInput} />
                            </td>
                          ))}
                          <td style={erpTd}><input value={formatDecimal4(safePurchaseNetWeight)} readOnly style={{ ...erpCellInput, ...erpReadOnlyCell }} /></td>
                          <td style={erpTd}><input name="rate" type="number" step="0.0001" value={formData.rate} onChange={handleChange} style={erpCellInput} /></td>
                          <td style={erpTd}><input value={formatMoney(purchaseGrossAmount)} readOnly style={{ ...erpCellInput, ...erpReadOnlyCell }} /></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="purchase-voucher-middle-bar" style={erpMiddleBar}>
                      <span></span>
                      <strong>Total Quantity : {formatDecimal4(safePurchaseNetWeight)}</strong>
                  </div>

                  <div className="purchase-voucher-bottom-grid" style={erpBottomGrid}>
                    <div className="purchase-voucher-bottom-panel" style={{ display: "grid", gap: 12 }}>
                      <div style={{ border: "1px solid #dbe4ef", borderRadius: 10, background: "#fff", overflow: "hidden" }}>
                        <div style={{ padding: "10px 12px", background: "#0b2a5b", color: "#fff", fontWeight: 800 }}>Journal / Deduction Details</div>
                        <div style={{ overflowX: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                            <thead>
                              <tr>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>Claim</th>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>Labour</th>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>Freight</th>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>CD %</th>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>CD Amount</th>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>TDS</th>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>Other</th>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>Adjustment</th>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>Round Off</th>
                                <th style={{ ...erpTh, background: "#eef4ff", textAlign: "center" }}>Total Deduction</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr>
                                <td style={erpTd}><input name="claim_amount" type="number" step="0.01" value={formData.claim_amount || formData.bags_claim} onChange={(e) => { handleChange(e); }} style={{ ...erpInput, width: "100%" }} /></td>
                                <td style={erpTd}><input name="labour" type="number" step="0.01" value={formData.labour} onChange={handleChange} style={{ ...erpInput, width: "100%" }} /></td>
                                <td style={erpTd}><input name="transport_charge" type="number" step="0.01" value={formData.transport_charge} onChange={handleChange} style={{ ...erpInput, width: "100%" }} /></td>
                                <td style={erpTd}><input name="cd_percent" type="number" step="0.01" value={formData.cd_percent} onChange={handleChange} style={{ ...erpInput, width: "100%" }} /></td>
                                <td style={erpTd}><input name="cd_amount" type="number" step="0.01" value={formData.cd_amount} onChange={handleChange} style={{ ...erpInput, width: "100%" }} /></td>
                                <td style={erpTd}><input name="tds_amount" type="number" step="0.01" value={formData.tds_amount} onChange={handleChange} style={{ ...erpInput, width: "100%" }} /></td>
                                <td style={erpTd}><input name="other_deduction" type="number" step="0.01" value={formData.other_deduction} onChange={handleChange} style={{ ...erpInput, width: "100%" }} /></td>
                                <td style={erpTd}><input name="adjustment_amount" type="number" step="0.01" value={formData.adjustment_amount} onChange={handleChange} style={{ ...erpInput, width: "100%" }} /></td>
                                <td style={erpTd}><input name="round_off" type="number" step="0.01" value={formData.round_off} onChange={handleChange} style={{ ...erpInput, width: "100%" }} /></td>
                                <td style={erpTd}><input value={formatMoney(purchaseTotalDeduction)} readOnly style={{ ...erpInput, width: "100%", background: "#f8fafc", fontWeight: 800 }} /></td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div style={{ border: "1px solid #dbe4ef", borderRadius: 10, background: "#fff", overflow: "hidden" }}>
                        <div style={{ padding: "10px 12px", background: "#f3f4f6", borderBottom: "1px solid #dbe4ef", fontWeight: 800 }}>Payment / Receipt Details</div>
                        <div style={{ padding: 12, display: "grid", gap: 10, color: "#64748b", fontSize: 13 }}>
                          <div>Purchase payment / receipt adjustment can be posted from voucher actions after save.</div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
                            <div style={smartInfoBoxStyle}><span>Gross Amount</span><strong>{formatMoney(purchaseGrossAmount)}</strong></div>
                            <div style={smartInfoBoxStyle}><span>Total Deduction</span><strong>{formatMoney(purchaseTotalDeduction)}</strong></div>
                            <div style={smartInfoBoxStyle}><span>Net Payable</span><strong>{formatMoney(purchaseNetPayable)}</strong></div>
                          </div>
                        </div>
                      </div>

                      <div style={{ border: "1px solid #dbe4ef", borderRadius: 10, background: "#fff", overflow: "hidden" }}>
                        <div style={{ padding: "10px 12px", background: "#f3f4f6", borderBottom: "1px solid #dbe4ef", fontWeight: 800 }}>ERP Summary</div>
                        <div style={{ padding: 12, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
                          <div style={smartInfoBoxStyle}><span>Gross Amount</span><strong>{formatMoney(purchaseGrossAmount)}</strong></div>
                          <div style={smartInfoBoxStyle}><span>GST Amount</span><strong>{formatMoney(purchaseGstDetails.gstAmount)}</strong></div>
                          <div style={smartInfoBoxStyle}><span>Grand Total</span><strong>{formatMoney(purchaseGrandTotal)}</strong></div>
                          <div style={smartInfoBoxStyle}><span>Total Deduction</span><strong>{formatMoney(purchaseTotalDeduction)}</strong></div>
                          <div style={smartInfoBoxStyle}><span>Round Off</span><strong>{formatMoney(purchaseRoundOff)}</strong></div>
                          <div style={{ ...smartInfoBoxStyle, background: "#0b2a5b", color: "#fff", borderColor: "#0b2a5b" }}><span>Net Amount Payable</span><strong>{formatMoney(purchaseNetPayable)}</strong></div>
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                        <button type="button" onClick={resetPurchaseDeductions} style={{ ...btnAction, background: "#64748b" }}>
                          Auto Fill / Reset
                        </button>
                        <button type="button" onClick={capturePurchaseDeductionsAsDefault} style={{ ...btnAction, background: "#0f766e" }}>
                          Save as Current
                        </button>
                      </div>

                      <div className="purchase-voucher-remarks" style={erpRemarksRow}>
                        <label style={erpLabel}>Narration</label>
                        <textarea name="description" value={formData.description} onChange={handleChange} rows={2} style={erpTextarea} />
                      </div>
                    </div>

                    <div className="purchase-voucher-bottom-panel">
                      <table style={erpMiniTable}>
                        <thead>
                          <tr><th style={erpTh}>Purchase Summary</th><th style={erpTh}>Amount</th></tr>
                        </thead>
                        <tbody>
                          <tr><td style={erpTd}>Gross Amount</td><td style={erpTd}>{formatMoney(purchaseGrossAmount)}</td></tr>
                          <tr><td style={erpTd}>GST</td><td style={erpTd}>{purchaseGstDetails.label}</td></tr>
                          <tr><td style={erpTd}>GST Amount</td><td style={erpTd}>{formatMoney(purchaseGstDetails.gstAmount)}</td></tr>
                          <tr><td style={{ ...erpTd, fontWeight: 800 }}>Grand Total</td><td style={{ ...erpTd, fontWeight: 800 }}>{formatMoney(purchaseGrandTotal)}</td></tr>
                          <tr><td style={erpTd}>Total Deduction</td><td style={erpTd}>{formatMoney(purchaseTotalDeduction)}</td></tr>
                          <tr><td style={erpTd}>Round Off</td><td style={erpTd}>{formatMoney(purchaseRoundOff)}</td></tr>
                          <tr><td style={erpTd}>Net Amount Payable</td><td style={erpTd}>{formatMoney(purchaseNetPayable)}</td></tr>
                        </tbody>
                      </table>

                      <div className="purchase-voucher-total-panel" style={erpTotalPanel}>
                        <span style={erpTotalLabel}>T O T A L</span>
                        <strong style={erpTotalAmount}>{formatMoney(purchaseNetPayable)}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              ) : isSaleVoucher ? (
                <div className="sale-voucher-mobile-form purchase-voucher-mobile-form" style={erpShell}>
                  <div className="purchase-voucher-titlebar sale-voucher-titlebar" style={erpTitleBar}>
                    <div style={erpTitleLeft}>
                      <span style={erpDocIcon}>S</span>
                      <span style={erpTitleText}>Sale</span>
                    </div>
                    <div style={erpMetaLine}>
                      <span>Subdocument : <strong>Sale</strong></span>
                      <span>Type : <strong>{editId ? "Regular [ Edit ]" : "Regular [ New ]"}</strong></span>
                      <span>Location</span>
                      <input value={selectedLocationName || ""} readOnly style={{ ...erpInput, width: 120 }} />
                    </div>
                  </div>

                  <div className="purchase-voucher-top-grid" style={erpTopGrid}>
                    <div style={erpPanelWide}>
                      <div style={erpRow}>
                        <label style={erpLabel}>Buyer Name</label>
                        <select name="buyer_id" value={formData.buyer_id || formData.company_id} onChange={handleChange} style={{ ...erpInput, ...erpFocusInput }}>
                          <option value="">Select Buyer</option>
                          {buyerNames.map((buyer) => (
                            <option key={buyer.id || buyer._id} value={buyer.id || buyer._id}>{buyer.name}</option>
                          ))}
                        </select>
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>Account</label>
                        {renderAccountSelect(erpInput)}
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>Consignee</label>
                        <select name="consignee_id" value={formData.consignee_id} onChange={handleChange} style={erpInput}>
                          <option value="">{formData.buyer_id || formData.company_id ? "Select Consignee" : "Select Buyer First"}</option>
                          {filteredConsignees.map((c) => (
                            <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>GSTIN</label>
                        <input value={selectedBuyer?.gst_no || selectedConsignee?.gst_no || ""} readOnly style={erpInput} />
                        <label style={{ ...erpLabel, width: 42, textAlign: "right" }}>State</label>
                        <input value={selectedBuyer?.state || selectedConsignee?.state || ""} readOnly style={{ ...erpInput, width: 90 }} />
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>PAN No.</label>
                        <input value={selectedBuyer?.pan_no || selectedConsignee?.pan_no || ""} readOnly style={erpInput} />
                        <label style={{ ...erpLabel, width: 50, textAlign: "right" }}>Mobile</label>
                        <input value={selectedBuyer?.mobile || selectedConsignee?.mobile || ""} readOnly style={{ ...erpInput, width: 110 }} />
                      </div>
                      {formData.sale_type === "direct" && (
                        <>
                          <div style={erpRow}>
                            <label style={erpLabel}>Location</label>
                            <select name="location_id" value={formData.location_id} onChange={handleChange} style={erpInput}>
                              <option value="">Select Location</option>
                              {locations.map((location) => (
                                <option key={location.id || location._id} value={location.id || location._id}>{location.name}</option>
                              ))}
                            </select>
                          </div>
                          <div style={erpRow}>
                            <label style={erpLabel}>Farmer</label>
                            <select name="farmer_id" value={formData.farmer_id} onChange={handleChange} style={erpInput}>
                              <option value="">Select Farmer</option>
                              {farmers.map((farmer) => (
                                <option key={farmer.id || farmer._id} value={farmer.id || farmer._id}>{farmer.name}</option>
                              ))}
                            </select>
                          </div>
                          <div style={erpRow}>
                            <label style={erpLabel}>Purchase Rate</label>
                            <input name="direct_purchase_rate" type="number" step="0.0001" value={formData.direct_purchase_rate} onChange={handleChange} style={erpInput} />
                          </div>
                          <div style={erpRow}>
                            <label style={erpLabel}>Purchase Amount</label>
                            <input value={formatMoney(directPurchaseQty * toNumber(formData.direct_purchase_rate))} readOnly style={erpInput} />
                          </div>
                          <div style={{ ...erpRow, display: "block" }}>
                            <button type="button" onClick={() => { void openSalePurchaseTagging(formData); }} style={{ ...btnAction, background: "#0f766e" }}>
                              F10 Purchase Bill Tagging
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    <div style={erpPanelWide}>
                      <div style={erpRow}>
                        <label style={erpLabel}>Warehouse Name</label>
                        <select name="warehouse_id" value={formData.warehouse_id} onChange={handleChange} style={erpInput}>
                          <option value="">Select Warehouse</option>
                          {warehouses.map((w) => (
                            <option key={w.id || w._id} value={w.id || w._id}>{w.name}</option>
                          ))}
                        </select>
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>Employee Name</label>
                        <select name="employee_id" value={formData.employee_id} onChange={handleChange} style={erpInput}>
                          <option value="">Select Employee</option>
                          {employees.map((e) => (
                            <option key={e.id || e._id} value={e.id || e._id}>{e.name}</option>
                          ))}
                        </select>
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>Employee Mobile</label>
                        <input value={selectedEmployeeMobile} readOnly style={erpInput} />
                      </div>
                    </div>

                    <div style={erpDocPanel}>
                      <div style={erpRow}>
                        <label style={erpLabel}>Sale Type</label>
                        <select name="sale_type" value={formData.sale_type || "direct"} onChange={handleChange} style={erpInput}>
                          <option value="direct">Direct Farmer Loading Sale</option>
                          <option value="warehouse">Warehouse Sale</option>
                        </select>
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>Number</label>
                        <input name="voucher_no" value={formData.voucher_no} onChange={handleChange} placeholder="Voucher No *" style={erpInput} required />
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>Date</label>
                        <input name="date" type="date" value={formData.date} onChange={handleChange} style={erpInput} required />
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>Unloading Date</label>
                        <input name="unloading_date" type="date" value={formData.unloading_date} onChange={handleChange} style={erpInput} />
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>Due Days</label>
                        <input name="due_days" type="number" min="0" value={formData.due_days} onChange={handleChange} style={erpInput} />
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>P.O No</label>
                        <input name="po_no" value={formData.po_no} onChange={handleChange} style={erpInput} />
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>Due Date</label>
                        <input name="due_date" type="date" value={formData.due_date} onChange={handleChange} style={erpInput} />
                      </div>
                      <div style={erpRow}>
                        <label style={erpLabel}>R. S. T No</label>
                        <input name="reference_id" value={formData.reference_id} onChange={handleChange} placeholder="R. S. T No" style={erpInput} />
                      </div>
                    </div>
                  </div>

                  <div className="purchase-voucher-section-label" style={erpSectionLabel}>GOODS SALE DETAILS</div>
                  <div className="purchase-voucher-table-wrap" style={erpGridWrap}>
                    <table style={erpItemsTable}>
                      <thead>
                        <tr>
                          <th style={{ ...erpTh, width: 54 }}>S.L No</th>
                          <th style={{ ...erpTh, minWidth: 250 }}>Product</th>
                          <th style={erpTh}>Packet</th>
                          <th style={erpTh}>Gross Wt</th>
                          <th style={erpTh}>Tare Wt</th>
                          <th style={erpTh}>New Wt</th>
                          <th style={erpTh}>Net Qty (Auto)</th>
                          <th style={erpTh}>Rate</th>
                          <th style={erpTh}>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td style={{ ...erpTd, textAlign: "center", fontWeight: 700 }}>1</td>
                          <td style={erpTd}>
                            <select name="product_id" value={formData.product_id} onChange={handleChange} style={erpCellInput}>
                              <option value="">Select Product</option>
                              {products.map((p) => (
                                <option key={p.id || p._id} value={p.id || p._id}>{p.name}</option>
                              ))}
                            </select>
                          </td>
                          <td style={erpTd}><input name="packet" type="number" step="0.0001" value={formData.packet} onChange={handleChange} style={erpCellInput} /></td>
                          <td style={erpTd}><input name="gross_weight" type="number" step="0.0001" value={formData.gross_weight} onChange={handleChange} style={erpCellInput} /></td>
                          <td style={erpTd}><input name="tare_weight" type="number" step="0.0001" value={formData.tare_weight} onChange={handleChange} style={erpCellInput} /></td>
                          <td style={erpTd}><input value={formatDecimal4(toNumber(formData.gross_weight) - toNumber(formData.tare_weight))} readOnly style={{ ...erpCellInput, ...erpReadOnlyCell }} /></td>
                          <td style={erpTd}><input value={formatDecimal4(saleQtyFromData(formData))} readOnly style={{ ...erpCellInput, ...erpReadOnlyCell }} /></td>
                          <td style={erpTd}><input name="rate" type="number" step="0.0001" value={formData.rate} onChange={handleChange} style={erpCellInput} /></td>
                          <td style={erpTd}><input value={formatMoney(saleGrossAmountFromData(formData))} readOnly style={{ ...erpCellInput, ...erpReadOnlyCell }} /></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div style={erpMiddleBar}>
                      <span></span>
                      <strong>Sale Date : {formData.date || "Not Set"}</strong>
                  </div>

                  <div style={erpBottomGrid}>
                    <div>
                      <table style={erpMiniTable}>
                        <thead>
                          <tr><th style={erpTh}>Particulars</th><th style={erpTh}>Amount</th></tr>
                        </thead>
                        <tbody>
                          <tr><td style={erpTd}>Lorry No</td><td style={erpTd}><input name="lorry_no" value={formData.lorry_no} onChange={handleChange} style={erpCellInput} /></td></tr>
                          <tr><td style={erpTd}>Add Mall Qty</td><td style={erpTd}><input
                            name="add_qty"
                            type="number"
                            step="0.0001"
                            value={formData.add_qty}
                            onChange={handleChange}
                            style={erpCellInput}
                            placeholder="Manual add qty"
                          /></td></tr>
                          <tr><td style={erpTd}>Other Deduction</td><td style={erpTd}><input name="other_deduction" type="number" step="0.0001" value={String(formData.other_deduction ?? "").trim() === "" ? (saleAutoOtherDeduction ? saleAutoOtherDeduction.toFixed(2) : "0.00") : formData.other_deduction} onChange={handleChange} style={erpCellInput} /></td></tr>
                          <tr><td style={erpTd}>Shortage (Auto)</td><td style={erpTd}>{formatMoney(saleShortageAmount)}</td></tr>
                          <tr><td style={erpTd}>Freight</td><td style={erpTd}><input name="transport_charge" type="number" step="0.0001" value={formData.transport_charge} onChange={handleChange} style={erpCellInput} /></td></tr>
                          <tr>
                            <td style={erpTd}>CD %</td>
                            <td style={erpTd}>
                              <div style={{ display: "grid", gridTemplateColumns: "80px 1fr", gap: 6 }}>
                                <input name="cd_percent" type="number" step="0.0001" value={formData.cd_percent} onChange={handleChange} style={erpCellInput} />
                                <input value={formatMoney(saleCashDiscountAmount)} readOnly style={{ ...erpCellInput, ...erpReadOnlyCell }} />
                              </div>
                            </td>
                          </tr>
                          <tr><td style={erpTd}>Claim</td><td style={erpTd}><input name="claim_amount" type="number" step="0.0001" value={String(formData.claim_amount ?? "").trim() === "" ? (saleAutoClaimAmount ? saleAutoClaimAmount.toFixed(2) : "0.00") : formData.claim_amount} onChange={handleChange} style={erpCellInput} /></td></tr>
                          <tr><td style={{ ...erpTd, fontWeight: 700 }}>Total Deduction</td><td style={{ ...erpTd, fontWeight: 700 }}>{formatMoney(saleDeductionTotal)}</td></tr>
                          <tr><td style={erpTd}>Round Off</td><td style={erpTd}><input name="round_off" type="number" step="0.0001" value={formData.round_off} onChange={handleChange} style={erpCellInput} /></td></tr>
                          <tr><td style={erpTd}>Auto / Reset</td><td style={erpTd}><button type="button" onClick={resetSaleDeductionsToAuto} style={{ ...btnAction, background: "#64748b", width: "100%" }}>Auto Fill / Reset</button></td></tr>
                          <tr><td style={erpTd}>F2 Voucher Pass</td><td style={erpTd}><button type="button" onClick={() => setShowSaleDeductionModal(true)} style={{ ...btnAction, background: "#0f766e", width: "100%" }}>F2 Voucher Pass</button></td></tr>
                        </tbody>
                      </table>
                      <div style={erpRemarksRow}>
                        <label style={erpLabel}>Narration</label>
                        <textarea name="description" value={formData.description} onChange={handleChange} rows={2} style={erpTextarea} />
                      </div>
                      {activeVoucherType === "sale" && (
                        <div style={smartInfoGridStyle}>
                          <div style={smartInfoBoxStyle}>
                            <span>Buyer Sale Qty</span>
                            <strong>{formatDecimal4(selectedBuyerSaleQty)}</strong>
                          </div>
                          <div style={smartInfoBoxStyle}>
                            <span>Balance Amount</span>
                            <strong>{formatMoney(selectedBuyerBalanceAmount)}</strong>
                          </div>
                          <div style={smartInfoBoxStyle}>
                            <span>Pending Amount</span>
                            <strong>{formatMoney(selectedBuyerPendingAmount)}</strong>
                          </div>
                          {formData.sale_type !== "direct" && (
                            <div style={smartInfoBoxStyle}>
                              <span>Warehouse Balance Qty</span>
                              <strong>{selectedWarehouseBalanceQty === null ? "-" : formatDecimal4(selectedWarehouseBalanceQty)}</strong>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <div style={{ marginBottom: 8, fontSize: 16, fontWeight: 900, color: "#0f172a" }}>Sale Summary</div>
                      <div style={{ border: "1px solid #dbe4ef", borderRadius: 8, padding: 12, background: "#fff", marginBottom: 10 }}>
                        <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 0.7, color: "#64748b", marginBottom: 4 }}>Farmer</div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: "#14532d" }}>
                          {getFarmerName(formData) !== "-"
                            ? getFarmerName(formData)
                            : (salePurchaseLinks.find((item) => item?.farmer_name)?.farmer_name || "-")}
                        </div>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                        <div style={{ border: "1px solid #b7e4d8", borderRadius: 8, overflow: "hidden", background: "#fff" }}>
                          <div style={{ padding: "8px 10px", background: "#e8f7f1", fontWeight: 800, color: "#166534" }}>Purchase Details</div>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                            <tbody>
                              <tr><td style={erpTd}>Qty × Rate</td><td style={erpTd}>{formatDecimal4(againstPurchaseTotalQty)} × {formatMoney(againstPurchaseTotalQty ? againstPurchaseTotalAmount / againstPurchaseTotalQty : 0)}</td></tr>
                              <tr><td style={erpTd}>Purchase Amount</td><td style={erpTd}>{formatMoney(againstPurchaseTotalAmount)}</td></tr>
                            </tbody>
                          </table>
                          <div style={{ padding: "7px 10px", background: "#f5fbf8", fontWeight: 800, color: "#166534", borderTop: "1px solid #d7eee6" }}>Purchase Deduction</div>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                            <tbody>
                              <tr><td style={erpTd}>Shortage</td><td style={erpTd}>{formatMoney(purchaseTaggedDeductionDetails.reduce((sum, d) => sum + d.shortage, 0))}</td></tr>
                              <tr><td style={erpTd}>Claim</td><td style={erpTd}>{formatMoney(purchaseTaggedDeductionDetails.reduce((sum, d) => sum + d.claim, 0))}</td></tr>
                              <tr><td style={erpTd}>Freight / Transport</td><td style={erpTd}>{formatMoney(purchaseTaggedDeductionDetails.reduce((sum, d) => sum + d.freight, 0))}</td></tr>
                              <tr><td style={erpTd}>Others</td><td style={erpTd}>{formatMoney(purchaseTaggedDeductionDetails.reduce((sum, d) => sum + d.others, 0))}</td></tr>
                              <tr><td style={erpTd}>Labour / Quality</td><td style={erpTd}>{formatMoney(purchaseTaggedDeductionDetails.reduce((sum, d) => sum + d.labour + d.moisture + d.dunki + d.fungus + d.discolour + d.lessBags, 0))}</td></tr>
                              <tr><td style={{ ...erpTd, fontWeight: 800 }}>Total Purchase Deduction</td><td style={{ ...erpTd, fontWeight: 800 }}>{formatMoney(purchaseTaggedDeductionTotal)}</td></tr>
                              <tr><td style={{ ...erpTd, fontWeight: 800, background: "#f5fbf8" }}>Net Purchase Value</td><td style={{ ...erpTd, fontWeight: 800, background: "#f5fbf8" }}>{formatMoney(netPurchaseSummaryValue)}</td></tr>
                            </tbody>
                          </table>
                        </div>

                        <div style={{ border: "1px solid #c9d7f0", borderRadius: 8, overflow: "hidden", background: "#fff" }}>
                          <div style={{ padding: "8px 10px", background: "#eef4ff", fontWeight: 800, color: "#1e40af" }}>Sale Details</div>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                            <tbody>
                              <tr><td style={erpTd}>Sale Amount</td><td style={erpTd}>{formatMoney(saleGrossAmountFromData(formData))}</td></tr>
                              <tr><td style={erpTd}>GST</td><td style={erpTd}>{saleGstDetails.label}</td></tr>
                              <tr><td style={erpTd}>GST Amount</td><td style={erpTd}>{formatMoney(saleGstDetails.gstAmount)}</td></tr>
                              <tr><td style={{ ...erpTd, fontWeight: 800, background: "#f5f8ff" }}>Grand Total</td><td style={{ ...erpTd, fontWeight: 800, background: "#f5f8ff" }}>{formatMoney(saleGrandTotal)}</td></tr>
                            </tbody>
                          </table>
                          <div style={{ padding: "7px 10px", background: "#f5f8ff", fontWeight: 800, color: "#1e40af", borderTop: "1px solid #d8e3f7" }}>Sale Deduction</div>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                            <tbody>
                              <tr><td style={erpTd}>Shortage</td><td style={erpTd}>{formatMoney(saleShortageAmount)}</td></tr>
                              <tr><td style={erpTd}>Claim</td><td style={erpTd}>{formatMoney(saleEffectiveClaimAmount)}</td></tr>
                              <tr><td style={erpTd}>Freight</td><td style={erpTd}>{formatMoney(saleTransportCharge)}</td></tr>
                              <tr><td style={erpTd}>Others</td><td style={erpTd}>{formatMoney(saleEffectiveOtherDeduction)}</td></tr>
                              <tr><td style={erpTd}>CD / Adjustment / TDS</td><td style={erpTd}>{formatMoney(saleCashDiscountAmount + toNumber(formData.adjustment_amount) + saleEffectiveTdsAmount)}</td></tr>
                              <tr><td style={{ ...erpTd, fontWeight: 800 }}>Total Sale Deduction</td><td style={{ ...erpTd, fontWeight: 800 }}>{formatMoney(saleDeductionTotal)}</td></tr>
                              <tr><td style={{ ...erpTd, fontWeight: 800 }}>Add Amount</td><td style={{ ...erpTd, fontWeight: 800, color: "#166534" }}>+ {formatMoney(saleAdditionalAmount)}</td></tr>
                              <tr><td style={erpTd}>Round Off</td><td style={erpTd}>{formatMoney(toNumber(formData.round_off))}</td></tr>
                              <tr><td style={{ ...erpTd, fontWeight: 800, background: "#f5f8ff" }}>Net Sale Value</td><td style={{ ...erpTd, fontWeight: 800, background: "#f5f8ff" }}>{formatMoney(saleNetReceivablePreview)}</td></tr>
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, marginTop: 10 }}>
                        <div style={{ ...erpTotalPanel, marginTop: 0, background: "#eef4ff" }}><span style={erpTotalLabel}>NET SALE</span><strong style={erpTotalAmount}>{formatMoney(saleNetReceivablePreview)}</strong></div>
                        <div style={{ ...erpTotalPanel, marginTop: 0, background: "#e8f7f1" }}><span style={erpTotalLabel}>NET PURCHASE</span><strong style={erpTotalAmount}>{formatMoney(netPurchaseSummaryValue)}</strong></div>
                        <div style={{ ...erpTotalPanel, marginTop: 0, background: (saleNetReceivablePreview - netPurchaseSummaryValue) >= 0 ? "#ecfdf5" : "#fef2f2" }}><span style={erpTotalLabel}>PROFIT / LOSS</span><strong style={{ ...erpTotalAmount, color: (saleNetReceivablePreview - netPurchaseSummaryValue) >= 0 ? "#047857" : "#b91c1c" }}>{formatMoney(saleNetReceivablePreview - netPurchaseSummaryValue)}</strong></div>
                      </div>

                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  {activeVoucherType === "payment" && (
                    <div className="payment-mobile-shell" style={paymentHeroCard}>
                      <div style={paymentHeroHeader}>
                        <div>
                          <div style={paymentEyebrow}>PAYMENT VOUCHER</div>
                          <h3 style={paymentHeroTitle}>Smart Payment Entry</h3>
                          <p style={paymentHeroSubtitle}>Select account, warehouse and pending farmer, then adjust purchase bills.</p>
                        </div>
                        <div style={paymentBadge}>Smart Entry</div>
                      </div>

                      <div style={paymentModeRow}>
                        {paymentModeOptions.map((option) => {
                          const isActive = activePaymentMode === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() =>
                                handlePaymentModeChange(option.value, {
                                  amount: formData.amount,
                                  farmer_id: formData.farmer_id,
                                  warehouse_id: formData.warehouse_id,
                                  company_account_id: formData.company_account_id,
                                })
                              }
                              style={{
                                ...paymentModeButton,
                                ...(isActive ? paymentModeButtonActive : {}),
                              }}
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>

                      <div style={paymentSelectorGrid}>
                        <SearchableSelect
                          label="Account"
                          value={formData.company_account_id}
                          options={companyAccounts.map((a) => ({
                            value: a.id || a._id,
                            label: a.account_name || a.name,
                          }))}
                          onChange={(value) => handleChange({ target: { name: "company_account_id", value } })}
                          placeholder="Choose account"
                        />
                        <SearchableSelect
                          label="Warehouse"
                          value={formData.warehouse_id}
                          options={paymentWarehouseOptions.map((w) => ({
                            value: w.id || w._id,
                            label: w.name,
                          }))}
                          onChange={(value) => handleChange({ target: { name: "warehouse_id", value } })}
                          placeholder={formData.company_account_id ? "Choose warehouse" : "Choose account first"}
                          disabled={!formData.company_account_id}
                        />
                        <SearchableSelect
                          label="Pending Farmer"
                          value={formData.farmer_id}
                          options={accountFarmers.map((f) => ({
                            value: f.id || f._id,
                            label: `${f.name}${f.outstanding !== undefined ? ` - Due Rs.${formatMoney(f.outstanding)}` : ""}`,
                          }))}
                          onChange={(value) => handleChange({ target: { name: "farmer_id", value } })}
                          placeholder={formData.warehouse_id ? "Choose pending farmer" : "Choose warehouse first"}
                          disabled={!formData.warehouse_id}
                        />
                      </div>

                      <div className="payment-financial-summary" style={paymentFinancialSummary}>
                        <div style={paymentStatCard}>
                          <span style={paymentStatLabel}>Total Bill</span>
                          <strong style={paymentStatValue}>Rs.{formatMoney(paymentTotalBill)}</strong>
                        </div>
                        <div style={paymentStatCard}>
                          <span style={paymentStatLabel}>Total Deduction</span>
                          <strong style={paymentStatValue}>Rs.{formatMoney(paymentTotalDeduction)}</strong>
                        </div>
                        <div style={paymentStatCard}>
                          <span style={paymentStatLabel}>Total Paid</span>
                          <strong style={paymentStatValue}>Rs.{formatMoney(paymentTotalPaid)}</strong>
                        </div>
                        <div style={{ ...paymentStatCard, ...paymentDueCard }}>
                          <span style={paymentStatLabel}>Total Due</span>
                          <strong style={{ ...paymentStatValue, color: "#b91c1c" }}>Rs.{formatMoney(paymentTotalDue)}</strong>
                        </div>
                      </div>

                      <div className="payment-entry-row" style={paymentEntryRow}>
                        <Field label="Payment Amount">
                          <input
                            name="amount"
                            type="number"
                            step="0.0001"
                            value={formData.amount}
                            onChange={(event) => {
                              handleChange(event);
                              setPaymentAdjustments([]);
                            }}
                            style={paymentAmountInput}
                            required
                          />
                        </Field>
                        <div style={paymentAdjustmentAction}>
                          <button
                            type="button"
                            onClick={openPaymentAdjustmentPopup}
                            style={{ ...btnAction, background: "#2563eb", minHeight: 42 }}
                            disabled={
                              !formData.company_account_id ||
                              !formData.warehouse_id ||
                              !formData.farmer_id ||
                              toNumber(formData.amount) <= 0
                            }
                          >
                            Open Adjustment
                          </button>
                          <span style={paymentAdjustedText}>
                            Adjusted: <strong>Rs.{formatMoney(paymentAdjustmentTotal)}</strong>
                          </span>
                        </div>
                      </div>

                      <div style={paymentSelectedBar}>
                        <span><b>Account:</b> {getAccountName(formData) || "Choose account"}</span>
                        <span><b>Warehouse:</b> {getWarehouseName(formData) || "Choose warehouse"}</span>
                        <span><b>Farmer:</b> {farmers.find((f) => String(f.id || f._id) === String(formData.farmer_id))?.name || "Pick the pending farmer"}</span>
                      </div>
                    </div>
                  )}
                  {activeVoucherType === "receipt" && (
                    <div className="payment-mobile-shell" style={paymentHeroCard}>
                      <div style={paymentHeroHeader}>
                        <div>
                          <div style={paymentEyebrow}>RECEIPT VOUCHER</div>
                          <h3 style={paymentHeroTitle}>Smart Receipt Entry</h3>
                          <p style={paymentHeroSubtitle}>Select account, warehouse and pending buyer, then adjust sale bills.</p>
                        </div>
                        <div style={paymentBadge}>Smart Entry</div>
                      </div>

                      <div style={paymentModeRow}>
                        {paymentModeOptions.map((option) => {
                          const isActive = activePaymentMode === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => handleChange({ target: { name: "payment_mode", value: option.value } })}
                              style={{
                                ...paymentModeButton,
                                ...(isActive ? paymentModeButtonActive : {}),
                              }}
                            >
                              {option.label === "Against Purchase Bills" ? "Against Sale Bills" : option.label}
                            </button>
                          );
                        })}
                      </div>

                      <div style={paymentSelectorGrid}>
                        <SearchableSelect
                          label="Account"
                          value={formData.company_account_id}
                          options={companyAccounts.map((account) => ({
                            value: account.id || account._id,
                            label: account.account_name || account.name,
                          }))}
                          onChange={(value) => handleChange({ target: { name: "company_account_id", value } })}
                          placeholder="Choose account"
                        />
                        <SearchableSelect
                          label="Warehouse"
                          value={formData.warehouse_id}
                          options={warehouses.map((warehouse) => ({
                            value: warehouse.id || warehouse._id,
                            label: warehouse.name,
                          }))}
                          onChange={(value) => handleChange({ target: { name: "warehouse_id", value } })}
                          placeholder={formData.company_account_id ? "Choose warehouse" : "Choose account first"}
                          disabled={!formData.company_account_id}
                        />
                        <SearchableSelect
                          label="Pending Buyer"
                          value={formData.company_id}
                          options={pendingReceiptBuyers.map((row) => {
                            const buyerId = String(row.company_id || row.buyer_id || row.id || "");
                            const buyer = buyerNames.find((item) => String(item.id || item._id) === buyerId);
                            return {
                              value: buyerId,
                              label: `${buyer?.name || row.buyer_name || row.company_name || buyerId}${row.outstanding !== undefined ? ` - Due Rs.${formatMoney(row.outstanding)}` : ""}`,
                            };
                          })}
                          onChange={(value) => handleChange({ target: { name: "company_id", value } })}
                          placeholder={formData.warehouse_id ? "Choose pending buyer" : "Choose warehouse first"}
                          disabled={!formData.warehouse_id}
                        />
                      </div>

                      <div className="payment-financial-summary" style={paymentFinancialSummary}>
                        <div style={paymentStatCard}>
                          <span style={paymentStatLabel}>Total Bill</span>
                          <strong style={paymentStatValue}>Rs.{formatMoney(partyOutstanding?.stats?.total_sale ?? partyOutstanding?.stats?.total_bill ?? 0)}</strong>
                        </div>
                        <div style={paymentStatCard}>
                          <span style={paymentStatLabel}>Total Deduction</span>
                          <strong style={paymentStatValue}>Rs.{formatMoney(partyOutstanding?.stats?.total_deduction ?? 0)}</strong>
                        </div>
                        <div style={paymentStatCard}>
                          <span style={paymentStatLabel}>Total Received</span>
                          <strong style={paymentStatValue}>Rs.{formatMoney(partyOutstanding?.stats?.total_receipt ?? partyOutstanding?.stats?.total_payment ?? 0)}</strong>
                        </div>
                        <div style={{ ...paymentStatCard, ...paymentDueCard }}>
                          <span style={paymentStatLabel}>Total Due</span>
                          <strong style={{ ...paymentStatValue, color: "#b91c1c" }}>Rs.{formatMoney(partyOutstanding?.stats?.outstanding ?? partyOutstanding?.outstanding ?? 0)}</strong>
                        </div>
                      </div>

                      <div className="payment-entry-row" style={paymentEntryRow}>
                        <Field label="Receipt Amount">
                          <input
                            name="amount"
                            type="number"
                            step="0.0001"
                            value={formData.amount}
                            onChange={(event) => {
                              handleChange(event);
                              setReceiptAdjustments([]);
                            }}
                            style={paymentAmountInput}
                            required
                          />
                        </Field>
                        <div style={paymentAdjustmentAction}>
                          <button
                            type="button"
                            onClick={openReceiptAdjustmentPopup}
                            style={{ ...btnAction, background: "#2563eb", minHeight: 42 }}
                            disabled={
                              !formData.company_account_id ||
                              !formData.warehouse_id ||
                              !formData.company_id ||
                              toNumber(formData.amount) <= 0
                            }
                          >
                            Open Adjustment
                          </button>
                          <span style={paymentAdjustedText}>
                            Adjusted: <strong>Rs.{formatMoney(receiptAdjustmentTotal)}</strong>
                          </span>
                        </div>
                      </div>

                      <div style={paymentSelectedBar}>
                        <span><b>Account:</b> {getAccountName(formData) || "Choose account"}</span>
                        <span><b>Warehouse:</b> {getWarehouseName(formData) || "Choose warehouse"}</span>
                        <span><b>Buyer:</b> {getBuyerName({ company_id: formData.company_id }) || "Pick the pending buyer"}</span>
                      </div>
                    </div>
                  )}
                  <div style={formGrid}>
                <Field label="Voucher No">
                  <input name="voucher_no" value={formData.voucher_no} onChange={handleChange} placeholder="Voucher No *" style={inp} required />
                </Field>
                <Field label="Date">
                  <input name="date" type="date" value={formData.date} onChange={handleChange} style={inp} required />
                </Field>
                {activeVoucherType === "sale" && (
                  <Field label="Sale Type">
                    <select name="sale_type" value={formData.sale_type || "direct"} onChange={handleChange} style={inp}>
                      <option value="direct">Direct Farmer Loading Sale</option>
                      <option value="warehouse">Warehouse Sale</option>
                    </select>
                  </Field>
                )}
                {(activeVoucherType !== "payment" && activeVoucherType !== "receipt" && (activeVoucherType !== "sale" || formData.sale_type !== "direct")) && (
                  <Field label="Warehouse">
                    <select name="warehouse_id" value={formData.warehouse_id} onChange={handleChange} style={inp}>
                      <option value="">Select Warehouse</option>
                      {warehouses.map((w) => (
                        <option key={w.id || w._id} value={w.id || w._id}>{w.name}</option>
                      ))}
                    </select>
                  </Field>
                )}
                {activeVoucherType !== "payment" && activeVoucherType !== "receipt" && (
                  <>
                    <Field label="Location">
                      <select name="location_id" value={formData.location_id} onChange={handleChange} style={inp}>
                        <option value="">Select Location</option>
                        {locations.map((l) => (
                          <option key={l.id || l._id} value={l.id || l._id}>{l.name}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Employee">
                      <select name="employee_id" value={formData.employee_id} onChange={handleChange} style={inp}>
                        <option value="">Select Employee</option>
                        {employees.map((e) => (
                          <option key={e.id || e._id} value={e.id || e._id}>{e.name}</option>
                        ))}
                      </select>
                    </Field>
                  </>
                )}
                {activeVoucherType !== "payment" && activeVoucherType !== "receipt" && <Field label="Account">
                  {renderAccountSelect(inp)}
                </Field>}
                {activeVoucherType === "sale" && formData.sale_type === "direct" && (
                  <>
                    <Field label="Farmer">
                      <select name="farmer_id" value={formData.farmer_id} onChange={handleChange} style={inp}>
                        <option value="">Select Farmer</option>
                        {farmers.map((farmer) => (
                          <option key={farmer.id || farmer._id} value={farmer.id || farmer._id}>{farmer.name}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Purchase Rate">
                      <input name="direct_purchase_rate" type="number" step="0.0001" value={formData.direct_purchase_rate} onChange={handleChange} style={inp} />
                    </Field>
                    <Field label="Purchase Amount">
                      <input value={formatMoney(directPurchaseQty * toNumber(formData.direct_purchase_rate))} readOnly style={readOnlyInp} />
                    </Field>
                  </>
                )}

                {(activeVoucherType === "purchase" || activeVoucherType === "payment") && (
                  <>
                    {activeVoucherType === "payment" && false && (
                      <Field label="Amount">
                        <input
                          name="amount"
                          type="number"
                          step="0.0001"
                          value={formData.amount}
                          onChange={(event) => {
                            handleChange(event);
                            setPaymentAdjustments([]);
                          }}
                          style={inp}
                          required
                        />
                      </Field>
                    )}
                    {activeVoucherType !== "payment" && <Field label="Farmer (Creditor)">
                      <select name="farmer_id" value={formData.farmer_id} onChange={handleChange} style={inp}>
                        <option value="">Select Farmer</option>
                        {(activeVoucherType === "payment" && formData.company_account_id
                          ? accountFarmers
                          : farmers
                        ).map((f) => (
                          <option key={f.id || f._id} value={f.id || f._id}>
                            {f.name}
                            {activeVoucherType === "payment" && formData.company_account_id && f.outstanding !== undefined
                              ? ` (Balance: ${formatMoney(f.outstanding)})`
                              : ""}
                          </option>
                        ))}
                        {activeVoucherType === "payment" && formData.company_account_id && accountFarmers.length === 0 && (
                          <option value="" disabled>
                            No farmers with outstanding balance for this account
                          </option>
                        )}
                      </select>
                    </Field>}
                    {false && partyOutstanding && activeVoucherType === "payment" && (
                      <div style={{ marginTop: 8, fontSize: 13, color: "#444", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <span>Party: <strong>{formData.company_account_id ? companyAccounts.find(ca => String(ca.id || ca._id) === String(formData.company_account_id))?.account_name || "-" : "-"}</strong></span>
                        <span>Farmer Bill: <strong>Rs.{formatMoney(partyOutstanding.stats?.total_purchase ?? partyOutstanding.total_purchase ?? 0)}</strong></span>
                        <span>Paid: <strong>Rs.{formatMoney(partyOutstanding.stats?.total_payment ?? partyOutstanding.total_payment ?? 0)}</strong></span>
                        <span>Balance: <strong>Rs.{formatMoney(partyOutstanding.stats?.outstanding ?? partyOutstanding.outstanding ?? 0)}</strong></span>
                        <button type="button" onClick={openPaymentAdjustmentPopup} style={{ ...btnAction, background: "#2563eb" }}>
                          Adjust Bills
                        </button>
                        <span>Adjusted: <strong>Rs.{formatMoney(paymentAdjustmentTotal)}</strong></span>
                      </div>
                    )}
                  </>
                )}

                {activeVoucherType === "sale" && (
                  <>
                    {activeVoucherType === "sale" ? (
                      <Field label="Buyer Name">
                        <select name="buyer_id" value={formData.buyer_id || formData.company_id} onChange={handleChange} style={inp}>
                          <option value="">Select Buyer</option>
                          {buyerNames.map((buyer) => (
                            <option key={buyer.id || buyer._id} value={buyer.id || buyer._id}>{buyer.name}</option>
                          ))}
                        </select>
                      </Field>
                    ) : (
                      <Field label="Buyer (Debtor)">
                        <select name="company_id" value={formData.company_id} onChange={handleChange} style={inp}>
                          <option value="">Select Buyer</option>
                          {buyerNames.map((c) => (
                            <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>
                          ))}
                        </select>
                      </Field>
                    )}
                    {partyOutstanding && activeVoucherType === "receipt" && (
                      <div style={{ marginTop: 8, fontSize: 13, color: "#444" }}>
                        Current outstanding: Rs.{formatMoney(partyOutstanding.stats?.outstanding ?? partyOutstanding.outstanding ?? 0)}
                      </div>
                    )}
                    <Field label="Consignee">
                      <div style={{ fontSize: 12, color: "#0f766e", fontWeight: 700, marginBottom: 4 }}>
                        {activeVoucherType === "sale" && (formData.buyer_id || formData.company_id)
                          ? `Buyer: ${getCompanyName({ company_id: formData.company_id || formData.buyer_id })}`
                          : "Select a buyer first"}
                      </div>
                      <select name="consignee_id" value={formData.consignee_id} onChange={handleChange} style={inp}>
                        <option value="">{activeVoucherType === "sale" && !(formData.buyer_id || formData.company_id) ? "Select Buyer First" : "Select Consignee"}</option>
                        {(activeVoucherType === "sale" ? filteredConsignees : consignees).map((c) => (
                          <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>
                        ))}
                      </select>
                    </Field>
                  </>
                )}

                {(activeVoucherType === "purchase" || activeVoucherType === "sale") && (
                  <>
                    <Field label="Product">
                      <select name="product_id" value={formData.product_id} onChange={handleChange} style={inp}>
                        <option value="">Select Product</option>
                        {products.map((p) => (
                          <option key={p.id || p._id} value={p.id || p._id}>{p.name}</option>
                        ))}
                      </select>
                    </Field>
                    {activeVoucherType === "sale" && formData.sale_type !== "direct" && (
                      <div style={{ gridColumn: "1 / -1", border: "1px solid #dbe3ef", borderRadius: 8, padding: 12, background: "#f8fafc" }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "#334155" }}>
                          <input
                            name="against_purchase_enabled"
                            type="checkbox"
                            checked={Boolean(formData.against_purchase_enabled)}
                            onChange={handleChange}
                          />
                          Against Purchase Bill / Farmer Bill
                        </label>
                        {formData.against_purchase_enabled && (
                          <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
                            <Field label="Farmer">
                              <select name="against_purchase_farmer_id" value={formData.against_purchase_farmer_id} onChange={handleChange} style={inp}>
                                <option value="">Select Farmer</option>
                                {farmers.map((farmer) => (
                                  <option key={farmer.id || farmer._id} value={farmer.id || farmer._id}>{farmer.name}</option>
                                ))}
                              </select>
                            </Field>
                            <div style={{ overflowX: "auto" }}>
                              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, background: "#fff" }}>
                                <thead>
                                  <tr style={reportHeaderRowStyle}>
                                    <th style={th}>Purchase Bill</th>
                                    <th style={th}>Date</th>
                                    <th style={th}>Farmer</th>
                                    <th style={th}>Qty</th>
                                    <th style={th}>Rate</th>
                                    <th style={th}>Against Qty</th>
                                    <th style={th}>Amount</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {againstPurchaseRows.map((purchase) => {
                                    const purchaseId = String(purchase.id || purchase._id || "");
                                    const link = againstPurchaseLinkMap.get(purchaseId) || {};
                                    const qty = toNumber(link.quantity);
                                    return (
                                      <tr key={purchaseId}>
                                        <td style={td}>{purchase.voucher_no || "-"}</td>
                                        <td style={td}>{formatLedgerDate(purchase.date)}</td>
                                        <td style={td}>{getFarmerName(purchase)}</td>
                                        <td style={td}>{formatDecimal4(purchase.total_qty || purchase.net_weight || purchase.quantity || 0)}</td>
                                        <td style={td}>{formatMoney(purchase.rate || 0)}</td>
                                        <td style={td}>
                                          <input
                                            type="number"
                                            step="0.0001"
                                            min="0"
                                            value={qty || ""}
                                            onChange={(event) => updateSalePurchaseLink(purchase, event.target.value)}
                                            style={{ ...inp, minWidth: 110 }}
                                          />
                                        </td>
                                        <td style={td}>{formatMoney(qty * toNumber(purchase.rate))}</td>
                                      </tr>
                                    );
                                  })}
                                  {againstPurchaseRows.length === 0 && (
                                    <tr><td colSpan={7} style={{ ...td, textAlign: "center", padding: 14 }}>No matching purchase bill found.</td></tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 13, color: "#334155" }}>
                              <strong>Against Qty: {formatDecimal4(againstPurchaseTotalQty)}</strong>
                              <strong>Purchase Amount: Rs.{formatMoney(againstPurchaseTotalAmount)}</strong>
                              <strong>Sale Qty: {formatDecimal4(saleDispatchQtyFromData(formData))}</strong>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    <Field label={activeVoucherType === "sale" ? "Loading Date" : "Date"}>
                      <input name="date" type="date" value={formData.date} onChange={handleChange} style={inp} />
                    </Field>
                    {activeVoucherType === "sale" && (
                      <Field label="Unloading Date">
                        <input name="unloading_date" type="date" value={formData.unloading_date} onChange={handleChange} style={inp} />
                      </Field>
                    )}
                    {activeVoucherType === "sale" && (
                      <>
                        <Field label="P.O No">
                          <input name="po_no" value={formData.po_no} onChange={handleChange} style={inp} />
                        </Field>
                        <Field label="Due Days">
                          <input name="due_days" type="number" min="0" value={formData.due_days} onChange={handleChange} style={inp} />
                        </Field>
                        <Field label="Due Date">
                          <input name="due_date" type="date" value={formData.due_date} onChange={handleChange} style={inp} />
                        </Field>
                      </>
                    )}
                    <Field label="Quantity">
                      <input name="quantity" type="number" step="0.0001" value={formData.quantity} onChange={handleChange} style={inp} />
                    </Field>
                    {activeVoucherType === "sale" && (
                      <Field label="Shortage Quantity">
                        <input name="shortage_quantity" type="number" step="0.0001" value={formData.shortage_quantity} onChange={handleChange} style={inp} />
                      </Field>
                    )}
                    <Field label="Rate">
                      <input name="rate" type="number" step="0.0001" value={formData.rate} onChange={handleChange} style={inp} />
                    </Field>
                    <Field label="Amount">
                      <input name="amount" type="number" step="0.0001" value={activeVoucherType === "sale" ? formatMoney(saleGrossAmountFromData(formData)) : formData.amount} onChange={handleChange} style={activeVoucherType === "sale" ? readOnlyInp : inp} readOnly={activeVoucherType === "sale"} />
                    </Field>
                    {activeVoucherType === "sale" && (
                      <>
                        <Field label="Claim Amount">
                          <input name="claim_amount" type="number" step="0.0001" value={formData.claim_amount} onChange={handleChange} style={inp} />
                        </Field>
                        <Field label="Other Deduction">
                          <input name="other_deduction" type="number" step="0.0001" value={formData.other_deduction} onChange={handleChange} style={inp} />
                        </Field>
                        <Field label="CD %">
                          <input name="cd_percent" type="number" step="0.0001" value={formData.cd_percent} onChange={handleChange} style={inp} />
                        </Field>
                        <Field label="CD Amount">
                          <input value={formatMoney(saleCashDiscountAmount)} readOnly style={readOnlyInp} />
                        </Field>
                        <Field label="Adjustment Amount">
                          <input name="adjustment_amount" type="number" step="0.0001" value={formData.adjustment_amount} onChange={handleChange} style={inp} />
                        </Field>
                        <Field label="TDS Amount">
                          <input name="tds_amount" type="number" step="0.0001" value={formData.tds_amount} onChange={handleChange} style={inp} />
                        </Field>
                        <Field label="Unloading Qty">
                          <input name="unloading_qty" type="number" step="0.0001" value={formData.unloading_qty} onChange={handleChange} style={inp} />
                        </Field>
                        <Field label="Net Receivable">
                          <input value={formatMoney(saleNetReceivablePreview)} readOnly style={readOnlyInp} />
                        </Field>
                        <Field label="FIFO Amount">
                          <input value={formatMoney(saleGrossAmountFromData(formData))} readOnly style={readOnlyInp} />
                        </Field>
                        <div style={{ marginTop: 8, fontSize: 13, color: "#444" }}>
                          Outstanding: Rs.{formatMoney(saleNetReceivablePreview)}
                        </div>
                        <div style={smartInfoGridStyle}>
                          <div style={smartInfoBoxStyle}><span>Buyer Sale Qty</span><strong>{formatDecimal4(selectedBuyerSaleQty)}</strong></div>
                          <div style={smartInfoBoxStyle}><span>Balance Amount</span><strong>{formatMoney(selectedBuyerBalanceAmount)}</strong></div>
                          <div style={smartInfoBoxStyle}><span>Pending Amount</span><strong>{formatMoney(selectedBuyerPendingAmount)}</strong></div>
                          {formData.sale_type !== "direct" && (
                            <div style={smartInfoBoxStyle}><span>Warehouse Balance Qty</span><strong>{selectedWarehouseBalanceQty === null ? "-" : formatDecimal4(selectedWarehouseBalanceQty)}</strong></div>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}

                {activeVoucherType === "payment" && (
                  <>
                    <Field label={activePaymentMode === "against" ? "Reference Bills" : activePaymentMode === "new_reference" ? "Reference / Note" : "Reference Note"}>
                      <input
                        name="reference_id"
                        value={activePaymentMode === "against"
                          ? paymentAdjustments.map((item) => item.voucher_no || item.purchase_voucher_no || item.purchase_id).filter(Boolean).join(", ")
                          : formData.reference_id}
                        onChange={handleChange}
                        style={activePaymentMode === "against" ? readOnlyInp : inp}
                        placeholder={activePaymentMode === "against" ? "Auto from adjusted purchase bill" : activePaymentMode === "new_reference" ? "Optional reference note" : "Optional note"}
                        readOnly={activePaymentMode === "against"}
                      />
                    </Field>
                  </>
                )}
                {activeVoucherType === "receipt" && (
                  <Field label="Reference / Note">
                    <input name="reference_id" value={formData.reference_id} onChange={handleChange} style={inp} placeholder="Optional reference note" />
                  </Field>
                )}

                {activeVoucherType === "journal" && (
                  <>
                    <Field label="Debit Account">
                      <input name="debit_account" value={formData.debit_account} onChange={handleChange} placeholder="Debit Account" style={inp} />
                    </Field>
                    <Field label="Credit Account">
                      <input name="credit_account" value={formData.credit_account} onChange={handleChange} placeholder="Credit Account" style={inp} />
                    </Field>
                    <Field label="Amount">
                      <input name="amount" type="number" step="0.0001" value={formData.amount} onChange={handleChange} style={inp} required />
                    </Field>
                  </>
                )}

                <div style={{ gridColumn: "1 / -1" }}>
                  <Field label="Description">
                    <textarea name="description" value={formData.description} onChange={handleChange} rows={2} style={{ ...inp, minHeight: 60, resize: "vertical" }} />
                  </Field>
                </div>

                {activeVoucherType === "purchase" && (
                  <div style={{ marginTop: 12, marginBottom: 12 }}>
                    <div style={{ marginBottom: "12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <h3 style={{ fontSize: 16, margin: 0 }}>Purchase Details</h3>
                      <button type="button" onClick={() => setShowPurchasePreview(true)} style={{ ...btnAction, background: "#0f766e" }}>Preview (F3)</button>
                    </div>
                    <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, background: "#fff" }}>
                      <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                          <thead>
                            <tr style={reportHeaderRowStyle}>
                              <th style={th}>Particulars</th>
                              <th style={th}>Value</th>
                              <th style={th}>Particulars</th>
                              <th style={th}>Value</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td style={td}>Packet</td>
                              <td style={td}>{formData.packet || "-"}</td>
                              <td style={td}>Gross Weight</td>
                              <td style={td}>{formatDecimal4(toNumber(formData.gross_weight))}</td>
                            </tr>
                            <tr>
                              <td style={td}>Tare Weight</td>
                              <td style={td}>{formatDecimal4(toNumber(formData.tare_weight))}</td>
                              <td style={td}>New Weight</td>
                              <td style={td}>{formatDecimal4(Math.max(toNumber(formData.gross_weight) - toNumber(formData.tare_weight), 0))}</td>
                            </tr>
                            <tr>
                              <td style={td}>Net Qty</td>
                              <td style={td}>{formatDecimal4(safePurchaseNetWeight)}</td>
                              <td style={td}>Rate</td>
                              <td style={td}>{formatMoney(toNumber(formData.rate))}</td>
                            </tr>
                            <tr>
                              <td style={td}>Gross Amount</td>
                              <td style={td}>{formatMoney(purchaseGrossAmount)}</td>
                              <td style={td}>Net Payable</td>
                              <td style={td}>{formatMoney(purchaseNetPayable)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div style={{ marginTop: 10, border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, background: "#fff" }}>
                      <div style={{ fontWeight: 800, marginBottom: 8 }}>Deduction Breakdown</div>
                      <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                          <thead>
                            <tr style={reportHeaderRowStyle}>
                              <th style={th}>Particulars</th>
                              <th style={th}>Value</th>
                              <th style={th}>Particulars</th>
                              <th style={th}>Value</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td style={td}>Less Bags Weight</td>
                              <td style={td}>{formatMoney(toNumber(formData.less_bags_weight))}</td>
                              <td style={td}>Moisture</td>
                              <td style={td}>{formatMoney(toNumber(formData.moisture))}</td>
                            </tr>
                            <tr>
                              <td style={td}>Dunki</td>
                              <td style={td}>{formatMoney(toNumber(formData.dunki))}</td>
                              <td style={td}>Fungus</td>
                              <td style={td}>{formatMoney(toNumber(formData.fungus))}</td>
                            </tr>
                            <tr>
                              <td style={td}>Discolour</td>
                              <td style={td}>{formatMoney(toNumber(formData.discolour))}</td>
                              <td style={td}>Others</td>
                              <td style={td}>{formatMoney(toNumber(formData.others))}</td>
                            </tr>
                            <tr>
                              <td style={td}>Bags Claim</td>
                              <td style={td}>{formatMoney(toNumber(formData.bags_claim))}</td>
                              <td style={td}>Labour</td>
                              <td style={td}>{formatMoney(toNumber(formData.labour))}</td>
                            </tr>
                            <tr>
                              <td style={td}>Freight</td>
                              <td style={td}>{formatMoney(toNumber(formData.transport_charge))}</td>
                              <td style={td}><strong>Total Deduction</strong></td>
                              <td style={td}><strong>{formatMoney(purchaseTotalDeduction)}</strong></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
                </div>
                </div>
              )}
            <div style={{ marginTop: 16, display: "flex", gap: 10 }}>
                <button type="submit" disabled={loading} style={btnPrimary}>
                  {loading ? "Saving..." : editId ? (activeVoucherType === "sale" ? "Save Deductions" : "Update Voucher") : "Save Voucher"}
                </button>
                {editId && (
                  <button type="button" onClick={() => profitLossReturnRef.current ? cancelProfitLossVoucherEdit() : (setEditId(null), setFormData(defaultForm()), setPaymentAdjustments([]), setReceiptAdjustments([]), setSalePurchaseLinks([]), setPartyOutstanding(null))} style={{ ...btnPrimary, background: "#64748b" }}>Cancel</button>
                )}
              </div>
            </form>
          </WarehouseVoucherPanel>

          <SaleExcelImportReviewModal
            review={saleImportReview}
            products={products}
            farmers={farmers}
            consignees={consignees}
            companyAccounts={companyAccounts}
            saving={finalizingSaleImport}
            onChangeSaleType={handleSaleImportTypeChange}
            onChangeEmployee={handleSaleImportEmployeeChange}
            onChangeField={handleSaleImportFieldChange}
            onConfirm={handleConfirmSaleExcelImport}
            onClose={() => !finalizingSaleImport && setSaleImportReview(null)}
          />

          <div style={card}>
            <div className={`mobile-collapsible-header ${showMobileVoucherHeader ? "" : "is-mobile-hidden"}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h3 style={{ marginTop: 0 }}>{activeVoucherType.charAt(0).toUpperCase() + activeVoucherType.slice(1)} Vouchers</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <button type="button" onClick={() => setVoucherSortAsc((prev) => !prev)} style={{ ...btnAction, background: voucherSortAsc ? "#0f766e" : "#64748b", padding: "6px 12px", fontSize: 12 }}>
                  {voucherSortAsc ? "Oldest First" : "Newest First"}
                </button>
                {activeVoucherType === "sale" && (
                  <>
                    {canCreateWarehouseLoading && <button type="button" onClick={() => { setWarehouseLoadingForm({ date: new Date().toISOString().slice(0, 10), warehouse_id: "", product_id: "", lorry_no: "", loading_qty: "", description: "" }); setWarehouseLoadingAllocations([]); setWarehouseLoadingBillSearch(""); setShowWarehouseLoadingModal(true); }} style={{ ...btnAction, background: "#1d4ed8" }}>
                      Warehouse Loading Entry
                    </button>}
                    <button type="button" onClick={() => setShowSaleAdjustedModal(true)} style={{ ...btnAction, background: "#0f766e" }}>
                      F5 Adjusted Sales
                    </button>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              className="mobile-section-toggle"
              onClick={() => setShowMobileVoucherHeader((prev) => !prev)}
            >
              {showMobileVoucherHeader ? "Hide Voucher Header" : "Show Voucher Header"}
            </button>
            <WarehouseVoucherTable
              activeVoucherType={activeVoucherType}
              filteredVoucherList={receiptDisplayVoucherList}
              th={th}
              td={td}
              reportHeaderRowStyle={reportHeaderRowStyle}
              getWarehouseName={getWarehouseName}
              getAccountName={getAccountName}
              getFarmerName={getFarmerName}
              getBuyerName={getBuyerName}
              getProductName={getProductName}
              formatLedgerDate={formatLedgerDate}
              formatDecimal4={formatDecimal4}
              formatMoney={formatMoney}
              consignees={consignees}
              companies={companies}
              selectedPaymentId={selectedPaymentId}
              onEditVoucher={handleEditVoucher}
              onDeleteVoucher={handleDeleteVoucher}
              onSelectPayment={setSelectedPaymentId}
              onGeneratePDF={handleGeneratePDF}
            />
            {activeVoucherType === "purchase" && (
              <div className="purchase-mobile-entry-list">
                {filteredVoucherList.map((item, i) => (
                  <div key={item.id || item._id || i} className="purchase-mobile-entry-card">
                    <div className="purchase-mobile-entry-head">
                      <div>
                        <span>#{i + 1}</span>
                        <strong>{item.voucher_no || "-"}</strong>
                      </div>
                      <em>{formatLedgerDate(item.date)}</em>
                    </div>
                    <div className="purchase-mobile-entry-grid">
                      <div><span>Farmer</span><strong>{getFarmerName(item)}</strong></div>
                      <div><span>Warehouse</span><strong>{getWarehouseName(item)}</strong></div>
                      <div><span>Account</span><strong>{getAccountName(item)}</strong></div>
                      <div><span>Product</span><strong>{getProductName(item)}</strong></div>
                      <div><span>Qty</span><strong>{formatDecimal4(item.total_qty || item.net_weight || item.quantity || 0)}</strong></div>
                      <div><span>Rate</span><strong>{formatMoney(item.rate || 0)}</strong></div>
                      <div className="wide"><span>Amount</span><strong>Rs.{formatMoney(item.net_amount_payable || item.amount || 0)}</strong></div>
                    </div>
                    <div className="purchase-mobile-entry-actions">
                      <button type="button" onClick={() => handleEditVoucher(item.id || item._id)}>Edit</button>
                      <button type="button" className="danger" onClick={() => handleDeleteVoucher(item.id || item._id)}>Delete</button>
                    </div>
                  </div>
                ))}
                {filteredVoucherList.length === 0 && (
                  <div className="purchase-mobile-empty">No vouchers found.</div>
                )}
              </div>
            )}
            {activeVoucherType === "sale" && (
              <div className="purchase-mobile-entry-list">
                {filteredVoucherList.map((item, i) => (
                  <div key={item.id || item._id || i} className="purchase-mobile-entry-card sale-mobile-entry-card">
                    <div className="purchase-mobile-entry-head">
                      <div>
                        <span>#{i + 1}</span>
                        <strong>{item.voucher_no || item.bill_no || "-"}</strong>
                      </div>
                      <em>{formatLedgerDate(item.date)}</em>
                    </div>
                    <div className="purchase-mobile-entry-grid">
                      <div><span>Buyer</span><strong>{getBuyerName(item)}</strong></div>
                      <div><span>Consignee</span><strong>{item.consignee_name || consignees.find((c) => String(c.id || c._id) === String(item.consignee_id))?.name || "-"}</strong></div>
                      <div><span>Account</span><strong>{getAccountName(item)}</strong></div>
                      <div><span>Warehouse</span><strong>{getWarehouseName(item)}</strong></div>
                      <div><span>Product</span><strong>{getProductName(item)}</strong></div>
                      <div><span>Qty</span><strong>{formatDecimal4(item.quantity || item.total_quantity || 0)}</strong></div>
                      <div><span>Rate</span><strong>{formatMoney(item.rate || 0)}</strong></div>
                      <div className="wide"><span>Net Receivable</span><strong>Rs.{formatMoney(item.net_receivable_amount || item.net_amount || item.amount || 0)}</strong></div>
                    </div>
                    <div className="purchase-mobile-entry-actions">
                      <button type="button" onClick={() => handleEditVoucher(item.id || item._id)}>Edit</button>
                      <button type="button" className="danger" onClick={() => handleDeleteVoucher(item.id || item._id)}>Delete</button>
                      <button type="button" className="pdf" onClick={() => handleGeneratePDF(item.id || item._id)}>PDF</button>
                    </div>
                  </div>
                ))}
                {filteredVoucherList.length === 0 && (
                  <div className="purchase-mobile-empty">No vouchers found.</div>
                )}
              </div>
            )}
            {activeVoucherType === "payment" && selectedVoucher && (
              <div style={{ marginTop: 14, padding: 14, border: "1px solid #cbd5e1", borderRadius: 8, background: "#f8fafc" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <strong>Selected Payment Voucher</strong>
                  <span style={{ color: "#0f766e", fontSize: 13 }}>{selectedVoucher.voucher_no || "-"}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 10, fontSize: 13 }}>
                  <div><strong>Date:</strong> {selectedVoucher.date || "-"}</div>
                  <div><strong>Account:</strong> {getAccountName(selectedVoucher)}</div>
                  <div><strong>Farmer:</strong> {getFarmerName(selectedVoucher)}</div>
                  <div><strong>Warehouse:</strong> {getWarehouseName(selectedVoucher)}</div>
                  <div><strong>Amount:</strong> Rs.{formatMoney(selectedVoucher.amount || selectedVoucher.net_amount || selectedVoucher.amount || 0)}</div>
                  <div><strong>Reference:</strong> {selectedVoucher.reference_id || selectedVoucher.reference_type || "-"}</div>
                </div>
                <div style={{ marginTop: 12 }}>
                  <strong>Adjustments</strong>
                  {(selectedVoucher.adjustments || []).length > 0 ? (
                    (selectedVoucher.adjustments || []).map((item, index) => (
                      <div key={`${item.purchase_id || item.voucher_no}-${index}`} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 0", borderBottom: index < (selectedVoucher.adjustments || []).length - 1 ? "1px solid #e2e8f0" : "none" }}>
                        <span>{item.voucher_no || item.purchase_voucher_no || item.purchase_id}</span>
                        <strong>Rs.{formatMoney(item.adjusted_amount || 0)}</strong>
                      </div>
                    ))
                  ) : (
                    <div style={{ color: "#475569", marginTop: 8 }}>No purchase bill adjustments available.</div>
                  )}
                </div>
              </div>
            )}
            {renderPaginationBar(voucherPage, totalVoucherPages, () => setVoucherPage((prev) => Math.max(1, prev - 1)), () => setVoucherPage((prev) => Math.min(totalVoucherPages, prev + 1)), voucherPageInfo.total, "vouchers")}
          </div>
        </div>
      ) : activeTab === "reports" ? (
        <div ref={reportPanelRef}>
          <WarehouseReportPanel
            activeReport={activeReport}
            activeVoucherButtonStyle={activeVoucherButtonStyle}
            voucherButtonStyle={voucherButtonStyle}
            voucherTypeRow={voucherTypeRow}
            card={card}
            btnAction={btnAction}
            reportLabels={reportLabels}
            showMobileReportHeader={showMobileReportHeader}
            onToggleReportHeader={() => setShowMobileReportHeader((prev) => !prev)}
            onSetActiveReport={setActiveReport}
            allowedReports={allowedReports}
            onDownloadPurchaseLedgerPdf={downloadPurchaseLedgerPdf}
            onDownloadSaleLedgerPdf={downloadSaleLedgerPdf}
            onSharePurchaseLedgerWhatsapp={sharePurchaseLedgerWhatsapp}
            onShareSaleLedgerWhatsapp={shareSaleLedgerWhatsapp}
          >
            {activeReport === "profit-loss" && (
              <div style={{ marginBottom: 14, padding: 18, border: "1px solid #cbdde8", borderRadius: 14, background: "linear-gradient(135deg, #f0fdfa 0%, #f8fafc 55%, #eff6ff 100%)", boxShadow: "0 4px 14px rgba(15, 23, 42, .06)" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, alignItems: "end" }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 7, minWidth: 0, fontSize: 12, fontWeight: 800, color: "#334155" }}>
                    Report Type
                    <select
                      value={profitLossMode}
                      onChange={(e) => {
                        const value = e.target.value === "warehouse" ? "warehouse" : "direct";
                        setReportData([]);
                        setReportPageInfo({ page: 1, pageSize: PAGE_SIZE, total: 0, hasMore: false });
                        setReportFilters((prev) => ({ ...prev, profit_loss_mode: value, profit_location_id: "", profit_employee_id: "", profit_farmer_id: "" }));
                        setReportPage(1);
                      }}
                      style={{ ...inp, width: "100%", minHeight: 42, boxSizing: "border-box", borderRadius: 8, borderColor: "#cbd5e1", background: "#fff" }}
                    >
                      <option value="direct">Direct Loading</option>
                      <option value="warehouse">Warehouse Wise</option>
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 7, minWidth: 0, fontSize: 12, fontWeight: 700, color: "#334155" }}>
                    Search
                    <input
                      type="search"
                      value={globalSearch}
                      onChange={(event) => setGlobalSearch(event.target.value)}
                      placeholder={profitLossMode === "warehouse" ? "Warehouse name" : "Bill, buyer, consignee..."}
                      style={{ ...inp, width: "100%", minHeight: 42, boxSizing: "border-box", borderRadius: 8, borderColor: "#cbd5e1", background: "#fff" }}
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 7, minWidth: 0, fontSize: 12, fontWeight: 700, color: "#334155" }}>From Date<input type="date" value={reportFilters.profit_from_date} onChange={(e) => updateReportFilter("profit_from_date", e.target.value)} style={{ ...inp, width: "100%", minHeight: 42, boxSizing: "border-box", borderRadius: 8, borderColor: "#cbd5e1", background: "#fff" }} /></label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 7, minWidth: 0, fontSize: 12, fontWeight: 700, color: "#334155" }}>To Date<input type="date" value={reportFilters.profit_to_date} onChange={(e) => updateReportFilter("profit_to_date", e.target.value)} style={{ ...inp, width: "100%", minHeight: 42, boxSizing: "border-box", borderRadius: 8, borderColor: "#cbd5e1", background: "#fff" }} /></label>
                  {profitLossMode === "direct" && (
                    <>
                      <SearchableSelect label="Buyer" value={reportFilters.profit_location_id} options={profitLossBuyerOptions.map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => updateReportFilter("profit_location_id", v)} placeholder="All Buyers" />
                      <SearchableSelect label="Consignee" value={reportFilters.profit_employee_id} options={profitLossConsigneeOptions.map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => updateReportFilter("profit_employee_id", v)} placeholder="All Consignees" />
                      <SearchableSelect label="All Farmers" value={reportFilters.profit_farmer_id} options={profitLossFarmerOptions.map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => updateReportFilter("profit_farmer_id", v)} placeholder="All Farmers" />
                    </>
                  )}
                  {profitLossMode === "warehouse" && hasPermission(user, "warehouse.trading.manage") && (
                    <button type="button" onClick={() => { setProfitLossManualEditingId(""); setProfitLossManualForm({ date: new Date().toISOString().slice(0, 10), warehouse_id: "", entry_type: "expense", amount: "", description: "" }); setShowProfitLossManualModal(true); }} style={{ ...btnAction, width: "100%", height: 42, boxSizing: "border-box", borderRadius: 8, background: "#0f766e", fontWeight: 700 }}>+ Manual Entry</button>
                  )}
                  <button type="button" onClick={() => { setGlobalSearch(""); setReportFilters((prev) => ({ ...prev, profit_loss_mode: profitLossMode, profit_from_date: "", profit_to_date: "", profit_location_id: "", profit_employee_id: "", profit_farmer_id: "" })); setReportPage(1); }} style={{ ...btnAction, width: "100%", height: 42, boxSizing: "border-box", borderRadius: 8, background: "#64748b", fontWeight: 700 }}>Clear Filters</button>
                  <label style={{ display: "flex", flexDirection: "column", gap: 7, minWidth: 0, fontSize: 12, fontWeight: 700, color: "#334155" }}>
                    Download Format
                    <select
                      value={profitLossDownloadType}
                      onChange={(e) => setProfitLossDownloadType(e.target.value === "pdf" ? "pdf" : "xlsx")}
                      style={{ ...inp, width: "100%", minHeight: 42, boxSizing: "border-box", borderRadius: 8, borderColor: "#cbd5e1", background: "#fff" }}
                    >
                      <option value="xlsx">Excel</option>
                      <option value="pdf">PDF</option>
                    </select>
                  </label>
                  <button type="button" onClick={() => downloadProfitLoss(profitLossDownloadType)} style={{ ...btnAction, width: "100%", height: 42, boxSizing: "border-box", borderRadius: 8, background: "#0f766e", fontWeight: 700 }}>Download</button>
                </div>
              </div>
            )}
            {activeReport === "profit-loss" && profitLossMode === "warehouse" && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8, marginBottom: 14 }}>
                {[
                  { label: "Purchase Bills", value: `${profitLossSummaryTotals.purchaseCount} · Rs.${formatMoney(profitLossSummaryTotals.purchaseAmount)}`, onClick: () => openProfitLossVoucherDetails(null, "purchase", "purchase_amount"), color: "#155e75" },
                  { label: "Sale Bills", value: `${profitLossSummaryTotals.saleCount} · Rs.${formatMoney(profitLossSummaryTotals.saleAmount)}`, onClick: () => openProfitLossVoucherDetails(null, "sale", "sale_amount"), color: "#166534" },
                  { label: "Total Add", value: `Rs.${formatMoney(profitLossSummaryTotals.additionalAmount)}`, onClick: () => openProfitLossVoucherDetails(null, "sale", "additional_amount"), color: "#0f766e" },
                  { label: "Round Off", value: `Rs.${formatMoney(profitLossSummaryTotals.roundOff)}`, onClick: () => openProfitLossVoucherDetails(null, "sale", "round_off"), color: "#0f766e" },
                  { label: "Total Less", value: `Rs.${formatMoney(profitLossSummaryTotals.totalLess)}`, onClick: () => openProfitLossVoucherDetails(null, "sale", "total_less"), color: "#b45309" },
                  { label: "Freight", value: `Rs.${formatMoney(profitLossSummaryTotals.freightAmount)}`, onClick: () => openProfitLossVoucherDetails(null, "sale", "freight_amount"), color: "#0369a1" },
                  { label: "Staff Expense", value: `Rs.${formatMoney(profitLossSummaryTotals.staffExpenses)}`, onClick: () => openProfitLossOverheadDetails(null, "expenses"), color: "#9f1239" },
                  { label: "Warehouse Rent", value: `Rs.${formatMoney(profitLossSummaryTotals.rent)}`, onClick: () => openProfitLossOverheadDetails(null, "rents"), color: "#6d4c0f" },
                  { label: "Manual Add", value: `Rs.${formatMoney(profitLossSummaryTotals.manualIncome)}`, onClick: () => openProfitLossOverheadDetails(null, "adjustments", "income"), color: "#166534" },
                  { label: "Manual Less", value: `Rs.${formatMoney(profitLossSummaryTotals.manualExpense)}`, onClick: () => openProfitLossOverheadDetails(null, "adjustments", "expense"), color: "#9f1239" },
                  { label: "Net Profit / Loss", value: `Rs.${formatMoney(profitLossSummaryTotals.netProfitLoss)}`, onClick: undefined, color: profitLossSummaryTotals.netProfitLoss >= 0 ? "#166534" : "#b91c1c" },
                ].map((item) => (
                  <button key={item.label} type="button" onClick={item.onClick} disabled={!item.onClick} style={{ textAlign: "left", padding: "11px 12px", minWidth: 0, border: "1px solid #dbe4ee", borderTop: `3px solid ${item.color}`, borderRadius: 8, background: "#fff", cursor: item.onClick ? "pointer" : "default" }}>
                    <span style={{ display: "block", color: "#64748b", fontSize: 11, fontWeight: 700, marginBottom: 5 }}>{item.label}</span>
                    <strong style={{ display: "block", color: item.color, fontSize: 14, overflowWrap: "anywhere" }}>{item.value}</strong>
                  </button>
                ))}
              </div>
            )}
            {activeReport === "purchase" && (
              <div style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap", marginBottom: 14 }}>
                <SearchableSelect
                  label="Account Filter"
                  value={reportFilters.company_account_id}
                  options={purchasePartyLedgerCompanyAccounts.map((account) => ({
                    value: account.id || account._id,
                    label: account.account_name || account.name,
                  }))}
                  onChange={(value) => updateReportFilter("company_account_id", value)}
                  placeholder="Select Account"
                />
                <SearchableSelect
                  label="Warehouse Filter"
                  value={reportFilters.warehouse_id}
                  options={purchasePartyLedgerWarehouses.map((warehouse) => ({
                    value: warehouse.id || warehouse._id,
                    label: warehouse.name,
                  }))}
                  onChange={(value) => updateReportFilter("warehouse_id", value)}
                  placeholder={reportFilters.company_account_id ? "Select Warehouse" : "Select Account First"}
                  disabled={!reportFilters.company_account_id}
                />
                <SearchableSelect
                  label="Farmer Filter"
                  value={reportFilters.farmer_id}
                  options={purchasePartyLedgerFarmers.map((farmer) => ({
                    value: farmer.id || farmer._id,
                    label: farmer.name,
                  }))}
                  onChange={(value) => updateReportFilter("farmer_id", value)}
                  placeholder={reportFilters.warehouse_id ? "Select Farmer" : "Select Warehouse First"}
                  disabled={!reportFilters.company_account_id || !reportFilters.warehouse_id}
                />
                {(reportFilters.farmer_id || reportFilters.warehouse_id || reportFilters.company_account_id || reportFilters.details_of_deduction) && (
                  <button
                    type="button"
                    onClick={() => setReportFilters({ farmer_id: "", warehouse_id: "", company_account_id: "", sale_buyer_id: "", sale_company_account_id: "", sale_journey_token: "", sale_lorry_no: "", sale_bill_no: "", details_of_deduction: false })}
                    style={{ ...btnAction, background: "#64748b", marginBottom: 1 }}
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            )}
            {activeReport === "purchase-party-ledger" && (
              <div style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap", marginBottom: 14 }}>
                <SearchableSelect
                  label="Account Filter"
                  value={reportFilters.company_account_id}
                  options={purchasePartyLedgerCompanyAccounts.map((account) => ({
                    value: account.id || account._id,
                    label: account.account_name || account.name,
                  }))}
                  onChange={(value) => updateReportFilter("company_account_id", value)}
                  placeholder="Select Account"
                />
                <SearchableSelect
                  label="Warehouse Filter"
                  value={reportFilters.warehouse_id}
                  options={purchasePartyLedgerWarehouses.map((warehouse) => ({
                    value: warehouse.id || warehouse._id,
                    label: warehouse.name,
                  }))}
                  onChange={(value) => updateReportFilter("warehouse_id", value)}
                  placeholder={reportFilters.company_account_id ? "Select Warehouse" : "Select Account First"}
                  disabled={!reportFilters.company_account_id}
                />
                <SearchableSelect
                  label="Farmer Filter"
                  value={reportFilters.farmer_id}
                  options={purchasePartyLedgerFarmers.map((farmer) => ({
                    value: farmer.id || farmer._id,
                    label: farmer.name,
                  }))}
                  onChange={(value) => updateReportFilter("farmer_id", value)}
                  placeholder={reportFilters.warehouse_id ? "Select Farmer" : "Select Warehouse First"}
                  disabled={!reportFilters.company_account_id || !reportFilters.warehouse_id}
                />
                <label style={{ display: "grid", gap: 6, minWidth: 190 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Journal / Deduction Details</span>
                  <select
                  value={reportFilters.details_of_deduction ? "details" : "all"}
                  onChange={(e) => updateReportFilter("details_of_deduction", e.target.value === "details")}
                  style={{ ...inp, minWidth: 190, height: 42 }}
                  title="Show purchase deduction entries in ledger"
                  >
                    <option value="all">Normal Ledger</option>
                    <option value="details">Details of Deduction</option>
                  </select>
                </label>
                {(reportFilters.farmer_id || reportFilters.warehouse_id || reportFilters.company_account_id || reportFilters.details_of_deduction) && (
                  <button
                    type="button"
                    onClick={() => setReportFilters({ farmer_id: "", warehouse_id: "", company_account_id: "", sale_buyer_id: "", sale_company_account_id: "", sale_journey_token: "", sale_lorry_no: "", sale_bill_no: "", details_of_deduction: false })}
                    style={{ ...btnAction, background: "#64748b", marginBottom: 1 }}
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            )}
            {(activeReport === "sale" || activeReport === "sale-party-ledger") && (
              <div style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap", marginBottom: 14 }}>
                <SearchableSelect
                  label="Account Filter"
                  value={reportFilters.company_account_id}
                  options={saleReportAccounts.map((account) => ({
                    value: account.id || account._id,
                    label: account.account_name || account.name,
                  }))}
                  onChange={(value) => updateReportFilter("company_account_id", value)}
                  placeholder="All Accounts"
                />
                <SearchableSelect
                  label="Warehouse Filter"
                  value={reportFilters.warehouse_id}
                  options={saleReportWarehouses.map((warehouse) => ({
                    value: warehouse.id || warehouse._id,
                    label: warehouse.name,
                  }))}
                  onChange={(value) => updateReportFilter("warehouse_id", value)}
                  placeholder="All Warehouses"
                  disabled={!reportFilters.company_account_id && saleReportWarehouses.length === 0}
                />
                <SearchableSelect
                  label="Buyer Filter"
                  value={reportFilters.sale_buyer_id}
                  options={saleReportBuyers.map((buyer) => ({
                    value: buyer.id || buyer._id,
                    label: buyer.name,
                  }))}
                  onChange={(value) => setReportFilters((prev) => ({ ...prev, sale_buyer_id: value }))}
                  placeholder="All Buyers"
                />
                {activeReport === "sale-party-ledger" && (
                  <label style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 170, fontSize: 12, fontWeight: 700, color: "#334155" }}>
                    Ledger View
                    <select
                      value={reportFilters.details_of_deduction ? "details" : "normal"}
                      onChange={(event) => updateReportFilter("details_of_deduction", event.target.value === "details")}
                      style={{ ...inp, minHeight: 38 }}
                    >
                      <option value="normal">Normal Ledger</option>
                      <option value="details">Detailed Ledger</option>
                    </select>
                  </label>
                )}
                {(reportFilters.warehouse_id || reportFilters.company_account_id || reportFilters.sale_buyer_id || (activeReport === "sale-party-ledger" && reportFilters.details_of_deduction)) && (
                  <button
                    type="button"
                    onClick={() => setReportFilters((prev) => ({ ...prev, farmer_id: "", warehouse_id: "", company_account_id: "", sale_buyer_id: "" }))}
                    style={{ ...btnAction, background: "#64748b", marginBottom: 1 }}
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            )}
            {activeReport === "sale-followup" && (
              <>
                <div style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap", marginBottom: 14 }}>
                  <SearchableSelect
                    label="Buyer"
                    value={reportFilters.sale_buyer_id}
                    options={saleReportBuyers.map((buyer) => ({
                      value: buyer.id || buyer._id,
                      label: buyer.name,
                    }))}
                    onChange={(value) => setReportFilters((prev) => ({ ...prev, sale_buyer_id: value }))}
                    placeholder="Click and type Buyer name"
                    inlineSearch
                  />

                  {reportFilters.sale_buyer_id && (() => {
                    const selectedRows = (Array.isArray(reportData) ? reportData : []).filter((row) => {
                      const rowBuyerId = String(row?.buyer_id || row?.company_id || "").trim();
                      return rowBuyerId === String(reportFilters.sale_buyer_id).trim();
                    });
                    const totalOutstanding = selectedRows.reduce((sum, row) => {
                      const balance = Number(row?.balance ?? row?.bill_balance ?? row?.outstanding ?? 0) || 0;
                      return sum + Math.max(0, balance);
                    }, 0);
                    return (
                      <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
                        <div style={{ minWidth: 190, padding: "9px 12px", border: "1px solid #fecaca", borderRadius: 10, background: "#fff7f7" }}>
                          <div style={{ fontSize: 10, fontWeight: 800, color: "#991b1b", textTransform: "uppercase" }}>Total Outstanding</div>
                          <div style={{ fontSize: 17, fontWeight: 900, color: "#b91c1c", marginTop: 2 }}>Rs.{formatMoney(totalOutstanding)}</div>
                        </div>
                        <button
                          type="button"
                          disabled={saleFollowupBuyerPdfLoading}
                          onClick={() => { void handleSaleFollowupBuyerPdf("download"); }}
                          style={{ ...btnAction, background: "#0f766e", marginBottom: 1, opacity: saleFollowupBuyerPdfLoading ? 0.65 : 1 }}
                        >
                          {saleFollowupBuyerPdfLoading ? "Preparing PDF..." : "Buyer PDF"}
                        </button>
                        <button
                          type="button"
                          disabled={saleFollowupBuyerPdfLoading}
                          onClick={() => { void handleSaleFollowupBuyerPdf("mail"); }}
                          style={{ ...btnAction, background: "#2563eb", marginBottom: 1, opacity: saleFollowupBuyerPdfLoading ? 0.65 : 1 }}
                        >
                          Mail PDF
                        </button>
                        <button
                          type="button"
                          disabled={saleFollowupBuyerPdfLoading}
                          onClick={() => { void handleSaleFollowupBuyerPdf("whatsapp"); }}
                          style={{ ...btnAction, background: "#15803d", marginBottom: 1, opacity: saleFollowupBuyerPdfLoading ? 0.65 : 1 }}
                        >
                          WhatsApp PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => setReportFilters((prev) => ({ ...prev, sale_buyer_id: "" }))}
                          style={{ ...btnAction, background: "#64748b", marginBottom: 1 }}
                        >
                          Clear Buyer
                        </button>
                      </div>
                    );
                  })()}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 14 }}>
                  {[
                    ["all", saleFollowupCounts.all],
                    ["payment_done", saleFollowupCounts.payment_done],
                    ["unloading_pending", saleFollowupCounts.unloading_pending],
                    ["pending", saleFollowupCounts.pending],
                  ].map(([key, count]) => {
                    const meta = saleFollowupStatusMeta[key];
                    const active = saleFollowupFilter === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSaleFollowupFilter(key)}
                        style={{
                          border: active ? `1px solid ${meta.color}` : "1px solid #e2e8f0",
                          background: active ? meta.bg : "#fff",
                          borderRadius: 14,
                          padding: "14px 16px",
                          cursor: "pointer",
                          textAlign: "left",
                          boxShadow: active ? "0 10px 24px rgba(15, 23, 42, 0.08)" : "none",
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", marginBottom: 6 }}>{meta.label}</div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: meta.color }}>{count}</div>
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
                  {["all", "payment_done", "unloading_pending", "pending"].map((key) => {
                    const meta = saleFollowupStatusMeta[key];
                    const active = saleFollowupFilter === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSaleFollowupFilter(key)}
                        style={{
                          ...btnAction,
                          background: active ? meta.color : "#e2e8f0",
                          color: active ? "#fff" : "#0f172a",
                        }}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                  {saleFollowupFilter !== "all" && (
                    <button type="button" onClick={() => setSaleFollowupFilter("all")} style={{ ...btnAction, background: "#64748b" }}>
                      Clear Filter
                    </button>
                  )}
                </div>
              </>
            )}
            {activeReport === "purchase-party-ledger" ? (
              <div style={ledgerSplitStyle}>
                <WarehouseReportTable
                  activeReport={activeReport}
                  activeReportColumns={activeReportColumns}
                  filteredReportData={filteredReportData}
                  tableCard={tableCard}
                  reportHeaderRowStyle={reportHeaderRowStyle}
                  th={th}
                  td={td}
                />
                <div className="purchase-mobile-report-list">
                  {filteredReportData.map((item, i) => (
                    <div
                      key={item.id || `${item.voucher_type || item.row_type}-${item.voucher_no || i}-${i}`}
                      className={`purchase-mobile-report-card ${item.row_type === "closing" ? "is-closing" : ""}`}
                    >
                      <div className="purchase-mobile-entry-head">
                        <div>
                          <span>{item.row_type === "closing" ? "Closing" : item.voucher_type || "Entry"}</span>
                          <strong>{item.voucher_no || item.farmer_name || "-"}</strong>
                        </div>
                        <em>{item.row_type === "closing" ? "" : formatLedgerDate(item.date)}</em>
                      </div>
                      <div className="purchase-mobile-entry-grid">
                        <div><span>Warehouse</span><strong>{item.row_type === "closing" ? "-" : getWarehouseName(item)}</strong></div>
                        <div><span>Debit</span><strong>{formatMoney(item.debit || 0)}</strong></div>
                        <div><span>Credit</span><strong>{formatMoney(item.credit || 0)}</strong></div>
                        <div className="wide"><span>Balance</span><strong>Rs.{formatMoney(Math.abs(item.balance || 0))}</strong></div>
                      </div>
                      {item.row_type !== "closing" && item.voucher_type === "Purchase" && (
                        <div className="purchase-mobile-entry-actions">
                          <button type="button" onClick={() => showPurchaseReportPreview(item)}>View</button>
                          <button type="button" onClick={() => handleEditPurchaseReport(item)}>Edit</button>
                          <button type="button" className="pdf" onClick={() => handlePurchaseReportPDF(item.purchase_id || item.id || item._id)}>PDF</button>
                        </div>
                      )}
                    </div>
                  ))}
                  {filteredReportData.length === 0 && (
                    <div className="purchase-mobile-empty">No data available.</div>
                  )}
                </div>
                {showPurchaseBillWise && (
                  <WarehouseBillWisePanel
                    title="Bill Wise Report"
                    onRefresh={loadReport}
                    btnAction={btnAction}
                    tableCard={tableCard}
                    billWisePanelStyle={billWisePanelStyle}
                    reportHeaderRowStyle={reportHeaderRowStyle}
                    th={th}
                    td={td}
                    rows={purchaseBillRows.map((row) => ({
                      key: row.purchase_id || row.voucher_no,
                      voucher_no: row.voucher_no,
                      farmer_name: row.farmer_name || getFarmerName(row) || "-",
                      account_name: getAccountName(row),
                      purchase_amount: formatMoney(row.purchase_amount || row.credit || 0),
                      payment_amount: formatMoney(row.payment_amount || 0),
                      journal_amount: formatMoney(row.journal_amount || 0),
                      receipt_amount: formatMoney(row.receipt_amount || 0),
                      bill_balance: formatMoney(row.bill_balance || 0),
                    }))}
                    selectedRow={selectedBill ? { key: selectedBill.purchase_id || selectedBill.voucher_no } : null}
                    onSelectRow={(rowKey) => setSelectedLedgerBillId(rowKey)}
                    rowColumns={[
                      { key: "bill", label: "Bill", render: (row) => row.voucher_no || "-" },
                      { key: "farmer", label: "Farmer", render: (row) => row.farmer_name },
                      { key: "account", label: "Account", render: (row) => row.account_name },
                      { key: "purchase", label: "Purchase", render: (row) => row.purchase_amount },
                      { key: "payment", label: "Payment", render: (row, rowKey, onSelect) => (
                        <button type="button" onClick={() => onSelect(rowKey)} style={linkButtonStyle}>{row.payment_amount}</button>
                      ) },
                      { key: "journal", label: "Journal", render: (row) => row.journal_amount },
                      { key: "receipt", label: "Receipt", render: (row) => row.receipt_amount },
                      { key: "balance", label: "Balance", render: (row) => row.bill_balance },
                    ]}
                    detailTitle={selectedBill?.voucher_no || "Select a bill"}
                    detailSubtitle="Payment details"
                    detailEmptyText="No payment adjusted against this bill."
                    detailRows={selectedBill?.payment_details || []}
                    detailRenderer={{
                      paymentDetailBoxStyle,
                      renderDetail: (detail, index) => (
                        <div key={`${detail.payment_voucher_no}-${index}`} style={paymentDetailRowStyle}>
                          <span>{detail.payment_date || "-"}</span>
                          <span>{detail.payment_voucher_no || "-"}</span>
                          <strong>Rs.{formatMoney(detail.adjusted_amount || 0)}</strong>
                        </div>
                      ),
                    }}
                  />
                )}
              </div>
            ) : activeReport === "sale-party-ledger" || activeReport === "sale-followup" || activeReport === "sale-journey" ? (
              <div style={ledgerSplitStyle}>
                <WarehouseReportTable
                  activeReport={activeReport}
                  activeReportColumns={activeReportColumns}
                  filteredReportData={filteredReportData}
                  tableCard={tableCard}
                  reportHeaderRowStyle={reportHeaderRowStyle}
                  th={th}
                  td={td}
                />
                {activeReport === "sale-party-ledger" && (
                  <div className="purchase-mobile-report-list">
                    {filteredReportData.map((item, i) => (
                      <div
                        key={item.id || `${item.voucher_type || item.row_type}-${item.voucher_no || i}-${i}`}
                        className={`purchase-mobile-report-card sale-mobile-entry-card ${item.row_type === "closing" ? "is-closing" : ""}`}
                      >
                        <div className="purchase-mobile-entry-head">
                          <div>
                            <span>{item.row_type === "closing" ? "Closing" : item.voucher_type || "Entry"}</span>
                            <strong>{item.voucher_no || item.party_name || item.buyer_name || item.company_name || item.consignee_name || "-"}</strong>
                          </div>
                          <em>{item.row_type === "closing" ? "" : formatLedgerDate(item.date)}</em>
                        </div>
                        <div className="purchase-mobile-entry-grid">
                          <div><span>Party</span><strong>{item.row_type === "closing" ? `Closing (${item.closing_side || ""})` : item.party_name || item.buyer_name || item.company_name || item.consignee_name || "-"}</strong></div>
                          <div><span>Account</span><strong>{item.row_type === "closing" ? "-" : getAccountName(item)}</strong></div>
                          <div><span>Warehouse</span><strong>{item.row_type === "closing" ? "-" : getWarehouseName(item)}</strong></div>
                          <div><span>Debit</span><strong>{formatMoney(item.debit || 0)}</strong></div>
                          <div><span>Credit</span><strong>{formatMoney(item.credit || 0)}</strong></div>
                          <div className="wide"><span>Balance</span><strong>Rs.{formatMoney(Math.abs(item.balance || 0))}</strong></div>
                        </div>
                      </div>
                    ))}
                    {filteredReportData.length === 0 && (
                      <div className="purchase-mobile-empty">No data available.</div>
                    )}
                  </div>
                )}

                {showSaleBillWise && activeReport === "sale-party-ledger" && (
                  <WarehouseBillWisePanel
                    title="Bill Wise Report"
                    onRefresh={loadReport}
                    btnAction={btnAction}
                    tableCard={tableCard}
                    billWisePanelStyle={billWisePanelStyle}
                    reportHeaderRowStyle={reportHeaderRowStyle}
                    th={th}
                    td={td}
                    rows={saleBillRows.map((row) => ({
                      key: row.sale_id || row.voucher_no,
                      voucher_no: row.voucher_no,
                      party_name: row.party_name || row.company_name || "-",
                      sale_amount: formatMoney(row.sale_amount || row.debit || 0),
                      receipt_amount: formatMoney(row.receipt_amount || 0),
                      journal_amount: formatMoney(row.journal_amount || 0),
                      bill_balance: formatMoney(row.bill_balance || 0),
                    }))}
                    selectedRow={selectedSaleBill ? { key: selectedSaleBill.sale_id || selectedSaleBill.voucher_no } : null}
                    onSelectRow={(rowKey) => setSelectedSaleLedgerBillId(rowKey)}
                    rowColumns={[
                      { key: "bill", label: "Bill", render: (row) => row.voucher_no || "-" },
                      { key: "party", label: "Party", render: (row) => row.party_name },
                      { key: "sale", label: "Sale", render: (row) => row.sale_amount },
                      { key: "receipt", label: "Receipt", render: (row, rowKey, onSelect) => (
                        <button type="button" onClick={() => onSelect(rowKey)} style={linkButtonStyle}>{row.receipt_amount}</button>
                      ) },
                      { key: "deduction", label: "Deduction", render: (row) => row.journal_amount },
                      { key: "balance", label: "Balance", render: (row) => row.bill_balance },
                    ]}
                    detailTitle={selectedSaleBill?.voucher_no || "Select a bill"}
                    detailSubtitle="Receipt details"
                    detailEmptyText="No receipt adjusted against this bill."
                    detailRows={selectedSaleBill?.payment_details || []}
                    detailRenderer={{
                      paymentDetailBoxStyle,
                      renderDetail: (detail, index) => (
                        <div key={`${detail.receipt_voucher_no}-${index}`} style={paymentDetailRowStyle}>
                          <span>{detail.receipt_date || "-"}</span>
                          <span>{detail.receipt_voucher_no || "-"}{detail.inferred_adjustment ? " (auto)" : ""}</span>
                          <strong>Rs.{formatMoney(detail.adjusted_amount || 0)}</strong>
                        </div>
                      ),
                    }}
                    footerNode={
                      <>
                        <div style={{ color: "#64748b", fontSize: 12, margin: "10px 0 8px" }}>Deduction details</div>
                        {(selectedSaleBill?.journal_details || []).length > 0 ? (
                          (selectedSaleBill.journal_details || []).map((detail, index) => (
                            <div key={`${detail.voucher_no}-${index}`} style={paymentDetailRowStyle}>
                              <span>{detail.date || "-"}</span>
                              <span>{detail.type || "-"}</span>
                              <strong>Rs.{formatMoney(detail.amount || 0)}</strong>
                            </div>
                          ))
                        ) : (
                          <div style={{ color: "#64748b", fontSize: 13 }}>No deduction posted against this bill.</div>
                        )}
                      </>
                    }
                    showJourney
                    journeySummary={
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginBottom: 10 }}>
                        <div style={smartInfoBoxStyle}>
                          <span>Leg Count</span>
                          <strong>{selectedSaleJourneyRows.length}</strong>
                        </div>
                        <div style={smartInfoBoxStyle}>
                          <span>Total Qty</span>
                          <strong>{formatDecimal4(selectedSaleJourneyTotalQty)}</strong>
                        </div>
                        <div style={smartInfoBoxStyle}>
                          <span>Total Amount</span>
                          <strong>{formatMoney(selectedSaleJourneyTotalAmount)}</strong>
                        </div>
                        <div style={smartInfoBoxStyle}>
                          <span>Balance Qty</span>
                          <strong>{formatDecimal4(selectedSaleJourneyBalanceQty)}</strong>
                        </div>
                      </div>
                    }
                    journeyRows={selectedSaleJourneyRows}
                    smartInfoBoxStyle={smartInfoBoxStyle}
                    formatMoney={formatMoney}
                    formatDecimal4={formatDecimal4}
                    formatLedgerDate={formatLedgerDate}
                  />
                )}
              </div>
            ) : (
              <>
                <WarehouseReportTable
                  activeReport={activeReport}
                  activeReportColumns={activeReportColumns}
                  filteredReportData={filteredReportData}
                  tableCard={tableCard}
                  reportHeaderRowStyle={reportHeaderRowStyle}
                  th={th}
                  td={td}
                  onSaleRowClick={showSaleReportPreview}
                />
                {activeReport === "purchase" && (
                  <div className="purchase-mobile-report-list">
                    {filteredReportData.map((item, i) => (
                      <div key={item.id || item._id || i} className="purchase-mobile-report-card">
                        <div className="purchase-mobile-entry-head">
                          <div>
                            <span>#{i + 1}</span>
                            <strong>{item.voucher_no || "-"}</strong>
                          </div>
                          <em>{formatLedgerDate(item.date)}</em>
                        </div>
                        <div className="purchase-mobile-entry-grid">
                          <div><span>Farmer</span><strong>{item.farmer_name || getFarmerName(item)}</strong></div>
                          <div><span>Warehouse</span><strong>{getWarehouseName(item)}</strong></div>
                          <div><span>Product</span><strong>{getProductName(item)}</strong></div>
                          <div><span>Net Qty</span><strong>{formatDecimal4(item.total_quantity || item.total_qty || item.net_weight || 0)}</strong></div>
                          <div><span>Rate</span><strong>{formatMoney(item.rate || 0)}</strong></div>
                          <div className="wide"><span>Net Payable</span><strong>Rs.{formatMoney(item.total_amount || item.net_amount_payable || 0)}</strong></div>
                        </div>
                        <div className="purchase-mobile-entry-actions">
                          <button type="button" onClick={() => showPurchaseReportPreview(item)}>View</button>
                          <button type="button" onClick={() => handleEditPurchaseReport(item)}>Edit</button>
                          <button type="button" className="pdf" onClick={() => handlePurchaseReportPDF(item.id || item._id)}>PDF</button>
                        </div>
                      </div>
                    ))}
                    {filteredReportData.length === 0 && (
                      <div className="purchase-mobile-empty">No data available.</div>
                    )}
                  </div>
                )}
                {activeReport === "sale" && (
                  <div className="purchase-mobile-report-list">
                    {filteredReportData.map((item, i) => (
                      <div
                        key={item.id || item._id || i}
                        className="purchase-mobile-report-card sale-mobile-entry-card"
                        style={{ cursor: "pointer" }}
                        onClick={() => showSaleReportPreview(item)}
                      >
                        <div className="purchase-mobile-entry-head">
                          <div>
                            <span>#{i + 1}</span>
                            <strong>{item.voucher_no || item.bill_no || "-"}</strong>
                          </div>
                          <em>{formatLedgerDate(item.date)}</em>
                        </div>
                        <div className="purchase-mobile-entry-grid">
                          <div><span>Buyer</span><strong>{getBuyerName(item)}</strong></div>
                          <div><span>Consignee</span><strong>{item.consignee_name || consignees.find((c) => String(c.id || c._id) === String(item.consignee_id))?.name || "-"}</strong></div>
                          <div><span>Account</span><strong>{getAccountName(item)}</strong></div>
                          <div><span>Warehouse</span><strong>{getWarehouseName(item)}</strong></div>
                          <div><span>Product</span><strong>{getProductName(item)}</strong></div>
                          <div><span>Total Qty</span><strong>{formatDecimal4(item.total_quantity || item.quantity || 0)}</strong></div>
                          <div className="wide"><span>Total Amount</span><strong>Rs.{formatMoney(item.total_amount || item.amount || 0)}</strong></div>
                        </div>
                        <div className="purchase-mobile-entry-actions">
                          <button type="button" onClick={() => showSaleReportPreview(item)}>View</button>
                          <button type="button" onClick={() => handleGeneratePDF(item.id || item._id)} className="pdf">PDF</button>
                        </div>
                      </div>
                    ))}
                    {filteredReportData.length === 0 && (
                      <div className="purchase-mobile-empty">No data available.</div>
                    )}
                  </div>
                )}
              </>
            )}
            {renderPaginationBar(
              reportPage,
              totalReportPages,
              () => setReportPage((prev) => Math.max(1, prev - 1)),
              () => setReportPage((prev) => Math.min(totalReportPages, prev + 1)),
              (["sale", "purchase", "payment", "warehouse-stock", "fifo-stock", "profit-loss"].includes(activeReport))
                ? Number(reportPageInfo.total || 0)
                : filteredReportDataAll.length,
              "rows"
            )}
          </WarehouseReportPanel>
        </div>
      ) : (
        <div style={{ padding: "28px 20px", border: "1px solid #e2e8f0", borderRadius: 12, background: "#fff", color: "#475569", textAlign: "center" }}>
          Click Vouchers or Reports to load that section.
        </div>
      )}
      {profitLossDetails && (
        <div style={modalOverlayStyle} onMouseDown={(event) => { if (event.target === event.currentTarget) setProfitLossDetails(null); }}>
          <section role="dialog" aria-modal="true" aria-label={profitLossDetails.title} style={{ width: "min(1080px, 96vw)", maxHeight: "90vh", overflow: "auto", background: "#fff", borderRadius: 10, border: "1px solid #cbd5e1", boxShadow: "0 24px 70px rgba(15, 23, 42, .28)" }}>
            <header style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", padding: "16px 18px", borderBottom: "1px solid #e2e8f0", background: "#f8fafc" }}>
              <div>
                <h3 style={{ margin: 0, color: "#0f172a", fontSize: 17 }}>{profitLossDetails.title}</h3>
                <div style={{ marginTop: 4, color: "#64748b", fontSize: 12 }}>
                  {profitLossDetails.total ?? profitLossDetails.rows?.length ?? 0} entries · Total: Rs.{formatMoney(getProfitLossDetailsTotal(profitLossDetails))}
                </div>
              </div>
              <div style={{ display: "flex", gap: 7, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <button type="button" disabled={profitLossDetails.loading} onClick={() => downloadProfitLossDetails("pdf")} style={{ ...btnAction, background: "#b91c1c" }}>PDF</button>
                <button type="button" disabled={profitLossDetails.loading} onClick={() => downloadProfitLossDetails("xlsx")} style={{ ...btnAction, background: "#0f766e" }}>Excel</button>
                <button type="button" onClick={() => setProfitLossDetails(null)} style={{ ...btnAction, background: "#475569" }}>Close</button>
              </div>
            </header>
            {profitLossDetails.loading ? (
              <div style={{ padding: 28, textAlign: "center", color: "#64748b" }}>Loading bill details...</div>
            ) : profitLossDetails.error ? (
              <div role="alert" style={{ padding: 24, color: "#b91c1c" }}>{profitLossDetails.error}</div>
            ) : (
              <div style={{ overflowX: "auto", padding: 14 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: "#0f766e", color: "#fff", textAlign: "left" }}>
                      <th style={th}>Date</th>
                      {profitLossDetails.type === "sale" || profitLossDetails.type === "purchase" ? (
                        <>
                          <th style={th}>Bill No</th>
                          <th style={th}>{profitLossDetails.type === "sale" ? "Buyer" : "Farmer"}</th>
                          <th style={th}>Product</th>
                          <th style={th}>Amount</th>
                          {profitLossDetails.type === "sale" && <><th style={th}>Add</th><th style={th}>Round Off</th><th style={th}>Less</th><th style={th}>Freight</th></>}
                          <th style={th}>Action</th>
                        </>
                      ) : (
                        <>
                          <th style={th}>{profitLossDetails.type === "expenses" ? "Staff / Particulars" : "Particulars"}</th>
                          {profitLossDetails.type === "adjustments" && <th style={th}>Entry</th>}
                          <th style={th}>Amount</th>
                          <th style={th}>Action</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {(profitLossDetails.rows || []).map((row, index) => {
                      const isVoucher = profitLossDetails.type === "sale" || profitLossDetails.type === "purchase";
                      const amount = profitLossDetails.type === "sale"
                        ? toNumber(row.amount || row.total_amount)
                        : profitLossDetails.type === "purchase"
                          ? toNumber(row.total_amount || row.net_amount_payable || row.amount)
                          : toNumber(row.amount);
                      return (
                        <tr key={row.id || row._id || `${row.date}-${index}`} style={{ background: index % 2 ? "#f8fafc" : "#fff" }}>
                          <td style={td}>{formatLedgerDate(row.date || row.rent_month)}</td>
                          {isVoucher ? (
                            <>
                              <td style={td}>{row.voucher_no || row.bill_no || "-"}</td>
                              <td style={td}>{profitLossDetails.type === "sale" ? row.buyer_name || row.company_name || "-" : row.farmer_name || "-"}</td>
                              <td style={td}>{row.product_name || "-"}</td>
                              <td style={{ ...td, fontWeight: 700 }}>{formatMoney(amount)}</td>
                              {profitLossDetails.type === "sale" && <><td style={td}>{formatMoney(row.additional_amount || 0)}</td><td style={td}>{formatMoney(row.round_off || 0)}</td><td style={td}>{formatMoney(row.total_less ?? 0)}</td><td style={td}>{formatMoney(row.transport_charge || 0)}</td></>}
                              <td style={td}><div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                                <button type="button" disabled={!hasPermission(user, profitLossDetails.type === "sale" ? "warehouse.trading.sale.edit" : "warehouse.trading.purchase.edit")} onClick={() => editProfitLossVoucher(row, profitLossDetails.type)} style={{ ...btnAction, padding: "5px 9px", background: "#2563eb" }}>Edit Bill</button>
                                {profitLossDetails.type === "sale" && row.transport_bilti_id && <button type="button" disabled={!hasPermission(user, "transport.manage")} onClick={() => editProfitLossFreight(row)} style={{ ...btnAction, padding: "5px 9px", background: "#0f766e" }}>Edit Freight</button>}
                              </div></td>
                            </>
                          ) : (
                            <>
                              <td style={td}>{[row.employee_name, row.description, row.warehouse_name].filter(Boolean).join(" · ") || "-"}</td>
                              {profitLossDetails.type === "adjustments" && <td style={td}>{row.entry_type === "income" ? "Add" : "Less"}</td>}
                              <td style={{ ...td, fontWeight: 700 }}>{formatMoney(amount)}</td>
                              <td style={td}>
                                {profitLossDetails.type === "expenses" && <button type="button" disabled={!hasPermission(user, "expense.edit")} onClick={() => editProfitLossExpense(row)} style={{ ...btnAction, padding: "5px 8px", background: "#2563eb" }}>Edit</button>}
                                {profitLossDetails.type === "rents" && <button type="button" disabled={!hasPermission(user, "warehouses.manage") && !hasPermission(user, "all")} onClick={() => editProfitLossRent(row)} style={{ ...btnAction, padding: "5px 8px", background: "#2563eb" }}>Edit</button>}
                                {profitLossDetails.type === "adjustments" && <div style={{ display: "flex", gap: 5 }}>
                                  {hasPermission(user, "warehouse.trading.manage") && <button type="button" onClick={() => editProfitLossManualEntry(row)} style={{ ...btnAction, padding: "5px 8px", background: "#2563eb" }}>Edit</button>}
                                  {hasPermission(user, "warehouse.trading.manage") && <button type="button" onClick={() => deleteProfitLossManualEntry(row)} style={{ ...btnAction, padding: "5px 8px", background: "#b91c1c" }}>Delete</button>}
                                </div>}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                    {!(profitLossDetails.rows || []).length && <tr><td colSpan={profitLossDetails.type === "sale" ? 10 : profitLossDetails.type === "purchase" ? 6 : profitLossDetails.type === "adjustments" ? 5 : 4} style={{ ...td, textAlign: "center", padding: 24, color: "#64748b" }}>No entries found for this period.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
      {showProfitLossManualModal && (
        <div style={modalOverlayStyle} onMouseDown={(event) => { if (event.target === event.currentTarget) setShowProfitLossManualModal(false); }}>
          <form onSubmit={saveProfitLossManualEntry} role="dialog" aria-modal="true" aria-label="Manual Profit/Loss entry" style={{ width: "min(560px, 96vw)", background: "#fff", borderRadius: 10, border: "1px solid #cbd5e1", boxShadow: "0 24px 70px rgba(15, 23, 42, .28)", padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
              <h3 style={{ margin: 0, color: "#0f172a" }}>{profitLossManualEditingId ? "Edit Manual Profit/Loss Entry" : "Manual Profit/Loss Entry"}</h3>
              <button type="button" onClick={() => setShowProfitLossManualModal(false)} style={{ ...btnAction, background: "#475569" }}>Close</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700, color: "#334155" }}>Date<input required type="date" value={profitLossManualForm.date} onChange={(event) => setProfitLossManualForm((current) => ({ ...current, date: event.target.value }))} style={inp} /></label>
              <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700, color: "#334155" }}>Warehouse<select required value={profitLossManualForm.warehouse_id} onChange={(event) => setProfitLossManualForm((current) => ({ ...current, warehouse_id: event.target.value }))} style={inp}><option value="">Select warehouse</option>{warehouses.map((warehouse) => <option key={warehouse.id || warehouse._id} value={warehouse.id || warehouse._id}>{warehouse.name}</option>)}</select></label>
              <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700, color: "#334155" }}>Entry Type<select value={profitLossManualForm.entry_type} onChange={(event) => setProfitLossManualForm((current) => ({ ...current, entry_type: event.target.value }))} style={inp}><option value="expense">Less · Expense</option><option value="income">Add · Income</option></select></label>
              <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700, color: "#334155" }}>Amount<input required type="number" min="0.01" step="0.01" value={profitLossManualForm.amount} onChange={(event) => setProfitLossManualForm((current) => ({ ...current, amount: event.target.value }))} style={inp} /></label>
              <label style={{ display: "grid", gap: 5, gridColumn: "1 / -1", fontSize: 12, fontWeight: 700, color: "#334155" }}>Particulars<input value={profitLossManualForm.description} onChange={(event) => setProfitLossManualForm((current) => ({ ...current, description: event.target.value }))} placeholder="Optional note" style={inp} /></label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
              <button type="button" onClick={() => setShowProfitLossManualModal(false)} style={{ ...btnAction, background: "#64748b" }}>Cancel</button>
              <button type="submit" disabled={profitLossManualSaving} style={{ ...btnAction, background: "#0f766e", opacity: profitLossManualSaving ? 0.7 : 1 }}>{profitLossManualSaving ? "Saving..." : profitLossManualEditingId ? "Save Changes" : "Save Entry"}</button>
            </div>
          </form>
        </div>
      )}
      {showProfitLossRentModal && (
        <div style={modalOverlayStyle} onMouseDown={(event) => { if (event.target === event.currentTarget) setShowProfitLossRentModal(false); }}>
          <form onSubmit={saveProfitLossRent} role="dialog" aria-modal="true" aria-label="Edit warehouse rent" style={{ width: "min(520px, 96vw)", background: "#fff", borderRadius: 10, border: "1px solid #cbd5e1", boxShadow: "0 24px 70px rgba(15, 23, 42, .28)", padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
              <h3 style={{ margin: 0, color: "#0f172a" }}>Edit Warehouse Rent</h3>
              <button type="button" onClick={() => setShowProfitLossRentModal(false)} style={{ ...btnAction, background: "#475569" }}>Close</button>
            </div>
            <div style={{ display: "grid", gap: 12 }}>
              <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700, color: "#334155" }}>Rent Month<input required type="month" value={profitLossRentForm.rent_month} onChange={(event) => setProfitLossRentForm((current) => ({ ...current, rent_month: event.target.value }))} style={inp} /></label>
              <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700, color: "#334155" }}>Booking Date<input required type="date" value={profitLossRentForm.booking_date} onChange={(event) => setProfitLossRentForm((current) => ({ ...current, booking_date: event.target.value }))} style={inp} /></label>
              <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700, color: "#334155" }}>Rent Amount<input required type="number" min="0" step="0.01" value={profitLossRentForm.monthly_rent} onChange={(event) => setProfitLossRentForm((current) => ({ ...current, monthly_rent: event.target.value }))} style={inp} /></label>
              <label style={{ display: "grid", gap: 5, fontSize: 12, fontWeight: 700, color: "#334155" }}>Remarks<input value={profitLossRentForm.remarks} onChange={(event) => setProfitLossRentForm((current) => ({ ...current, remarks: event.target.value }))} style={inp} /></label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
              <button type="button" onClick={() => setShowProfitLossRentModal(false)} style={{ ...btnAction, background: "#64748b" }}>Cancel</button>
              <button type="submit" disabled={profitLossManualSaving} style={{ ...btnAction, background: "#0f766e" }}>{profitLossManualSaving ? "Saving..." : "Save Changes"}</button>
            </div>
          </form>
        </div>
      )}
      {showPaymentAdjustPopup && (
        <div style={modalOverlayStyle}>
          <WarehouseAdjustModal
            title="Payment Adjustment"
          subtitle="Account → Warehouse → Pending Farmer → Purchase Bills"
            actionButton={btnAction}
            controls={
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 12 }}>
                <SearchableSelect
                  label="Account"
                  value={formData.company_account_id}
                  options={companyAccounts.map((a) => ({ value: a.id || a._id, label: a.account_name || a.name }))}
                  onChange={(value) => handleChange({ target: { name: "company_account_id", value } })}
                  placeholder="Choose account"
                />
                <SearchableSelect
                  label="Warehouse"
                  value={formData.warehouse_id}
                  options={paymentWarehouseOptions.map((w) => ({ value: w.id || w._id, label: w.name }))}
                  onChange={(value) => handleChange({ target: { name: "warehouse_id", value } })}
                  placeholder={formData.company_account_id ? "Choose warehouse" : "Choose account first"}
                  disabled={!formData.company_account_id}
                />
                <SearchableSelect
                  label="Pending Farmer"
                  value={formData.farmer_id}
              options={accountFarmers.map((f) => ({ value: f.id || f._id, label: `${f.name}${f.outstanding !== undefined ? ` - Pending Rs.${formatMoney(f.outstanding)}` : ""}` }))}
                  onChange={(value) => handleChange({ target: { name: "farmer_id", value } })}
                  placeholder={formData.warehouse_id ? "Choose pending farmer" : "Choose warehouse first"}
                  disabled={!formData.warehouse_id}
                />
              </div>
            }
            tableCard={{ ...paymentAdjustModalStyle, ...tableCard }}
            reportHeaderRowStyle={reportHeaderRowStyle}
            th={th}
            td={td}
            billSearch={paymentBillSearch}
            onBillSearchChange={setPaymentBillSearch}
            selectedRowKey={selectedPaymentBillId}
            onRowSelect={(row) => selectPaymentBill(row)}
            onEnterAdjust={(row) => handlePaymentBillEnter(row)}
            getRowKey={(row) => row.row?.id || row.row?._id || row.row?.purchase_id || row.key}
            getRowSearchText={(row) => row?.voucher_no || row?.bill_no || ""}
            rows={(partyOutstanding?.purchases || []).filter((row) => toNumber(row.pending_amount) > 0).map((row) => ({
              key: row.id || row._id,
              date: row.date || "-",
              voucher_no: row.voucher_no || row.bill_no || "-",
              bill_no: row.bill_no || row.voucher_no || "-",
              warehouse: getWarehouseName(row),
              amount: formatMoney(row.net_amount_payable ?? row.amount ?? 0),
              adjusted: formatMoney(row.adjusted_amount || 0),
              pending: formatMoney(row.pending_amount ?? row.net_amount_payable ?? row.amount ?? 0),
              row,
            }))}
            columns={[
              { key: "date", label: "Date", render: (row) => row.date },
              { key: "voucher", label: "Voucher No", render: (row) => row.voucher_no },
              { key: "warehouse", label: "Warehouse", render: (row) => row.warehouse },
              { key: "amount", label: "Bill Amount", render: (row) => row.amount },
              { key: "adjusted", label: "Adjusted", render: (row) => row.adjusted },
              { key: "pending", label: "Pending", render: (row) => row.pending },
              {
                key: "adjAmount",
                label: "Adjustment Amount",
                render: (row) => (
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    max={row.row.pending_amount ?? row.row.net_amount_payable ?? row.row.amount ?? 0}
                    value={selectedAdjustmentFor(row.key)}
                    onChange={(event) => setPaymentAdjustmentAmount(row.row, event.target.value)}
                    style={{ ...inp, padding: "7px 8px" }}
                  />
                ),
              },
            ]}
            emptyText="No pending purchase bills found."
            onAutoAdjust={autoFillPaymentAdjustments}
            autoAdjustLabel={`Auto Adjust Rs.${formatMoney(formData.amount)}`}
            onClose={() => {
              setShowPaymentAdjustPopup(false);
              setPaymentBillSearch("");
              setSelectedPaymentBillId("");
            }}
            onClear={() => {
              setPaymentAdjustments([]);
              setPaymentBillSearch("");
              setSelectedPaymentBillId("");
            }}
            onConfirm={() => {
              setShowPaymentAdjustPopup(false);
              setPaymentBillSearch("");
              setSelectedPaymentBillId("");
            }}
            confirmDisabled={Math.abs(paymentAdjustmentTotal - toNumber(formData.amount)) > 0.0001}
          />
        </div>
      )}
      {showReceiptAdjustPopup && (
        <div style={modalOverlayStyle}>
          <WarehouseAdjustModal
            title="Receipt Adjustment"
            subtitle="Company and warehouse wise pending sale bills"
            actionButton={btnAction}
            tableCard={{ ...paymentAdjustModalStyle, ...tableCard }}
            reportHeaderRowStyle={reportHeaderRowStyle}
            th={th}
            td={td}
            rows={(partyOutstanding?.sales || []).filter((row) => toNumber(row.pending_amount) > 0).map((row) => ({
              key: row.id || row._id,
              date: row.date || "-",
              voucher_no: row.voucher_no || "-",
              warehouse: getWarehouseName(row),
              amount: formatMoney(row.amount || 0),
              adjusted: formatMoney(row.adjusted_amount || 0),
              pending: formatMoney(row.pending_amount || 0),
              row,
            }))}
            columns={[
              { key: "date", label: "Date", render: (row) => row.date },
              { key: "voucher", label: "Voucher No", render: (row) => row.voucher_no },
              { key: "warehouse", label: "Warehouse", render: (row) => row.warehouse },
              { key: "amount", label: "Bill Amount", render: (row) => row.amount },
              { key: "adjusted", label: "Adjusted", render: (row) => row.adjusted },
              { key: "pending", label: "Pending", render: (row) => row.pending },
              {
                key: "adjAmount",
                label: "Adjustment Amount",
                render: (row) => (
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    max={row.row.pending_amount || row.row.amount || 0}
                    value={selectedAdjustmentForReceipt(row.key)}
                    onChange={(event) => setReceiptAdjustmentAmount(row.row, event.target.value)}
                    style={{ ...inp, padding: "7px 8px" }}
                  />
                ),
              },
            ]}
            emptyText="No pending sale bills found."
            onAutoAdjust={autoFillReceiptAdjustments}
            autoAdjustLabel={`Auto Adjust Rs.${formatMoney(formData.amount)}`}
            onClose={() => setShowReceiptAdjustPopup(false)}
            onClear={() => setReceiptAdjustments([])}
            onConfirm={() => setShowReceiptAdjustPopup(false)}
            confirmDisabled={Math.abs(receiptAdjustmentTotal - toNumber(formData.amount)) > 0.0001}
          />
        </div>
      )}
      {showSalePurchaseTagModal && (
        <div style={{ position: "fixed", inset: 0, zIndex: 1200, background: "rgba(15, 23, 42, 0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "min(1080px, 100%)", maxHeight: "88vh", overflow: "auto", background: "#fff", borderRadius: 10, padding: 18, boxShadow: "0 20px 50px rgba(15, 23, 42, 0.28)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0 }}>Purchase Bill Tagging</h3>
                <span style={{ fontSize: 12, color: "#64748b" }}>{showTaggedSalePurchases ? "Tagged purchase bills for this sale" : "Available matching purchase bills"}</span>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => setShowTaggedSalePurchases(false)} style={{ ...btnAction, background: "#0f766e" }}>Available Bills</button>
                <button type="button" onClick={() => setShowTaggedSalePurchases(true)} style={{ ...btnAction, background: "#1d4ed8" }}>F5 Tagged Bills</button>
                <button type="button" onClick={() => { setShowSalePurchaseTagModal(false); setSalePurchaseTagSearch(""); }} style={{ ...btnAction, background: "#64748b" }}>Close</button>
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <input
                autoFocus
                value={salePurchaseTagSearch}
                onChange={(event) => setSalePurchaseTagSearch(event.target.value)}
                placeholder="Search by bill, farmer, lorry or consignee"
                style={{ ...inp, width: "100%" }}
              />
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead><tr style={reportHeaderRowStyle}><th style={th}>Bill</th><th style={th}>Date</th><th style={th}>Farmer</th><th style={th}>Lorry</th><th style={th}>Weight</th><th style={th}>Consignee</th><th style={th}>Rate</th><th style={th}>Amount</th><th style={th}>{showTaggedSalePurchases ? "Status" : "Action"}</th></tr></thead>
                <tbody>
                  {filteredSalePurchaseTagRows.map((purchase) => {
                    const tag = buildSalePurchaseTag(purchase, formData.farmer_id || formData.against_purchase_farmer_id || "");
                    return <tr key={purchase.purchase_id || purchase.id || purchase._id}>
                      <td style={td}>{purchase.voucher_no || tag.voucher_no || "-"}</td><td style={td}>{formatLedgerDate(purchase.date || tag.date)}</td><td style={td}>{purchase.farmer_name || tag.farmer_name || "-"}</td><td style={td}>{purchase.lorry_no || tag.lorry_no || "-"}</td><td style={td}>{formatDecimal4(purchase.weight || purchase.quantity || tag.weight || 0)}</td><td style={td}>{purchase.consignee_name || tag.consignee_name || "-"}</td><td style={td}>{formatMoney(purchase.rate || tag.rate || 0)}</td><td style={td}>{formatMoney(purchase.amount || tag.amount || 0)}</td>
                      <td style={td}>{showTaggedSalePurchases ? <button type="button" onClick={() => void untagDirectSalePurchase(purchase.purchase_id || purchase.id || purchase._id)} style={{ ...btnAction, background: "#dc2626", padding: "4px 8px", fontSize: 11 }}>Untag</button> : <button type="button" onClick={() => void tagDirectSalePurchase(purchase)} style={{ ...btnAction, background: "#1d4ed8", padding: "4px 8px", fontSize: 11 }}>Tag</button>}</td>
                    </tr>;
                  })}
                  {filteredSalePurchaseTagRows.length === 0 && <tr><td style={{ ...td, textAlign: "center", color: "#64748b" }} colSpan={9}>{salePurchaseTagSearch ? "No purchase bill matches your search." : showTaggedSalePurchases ? "No purchase bill has been tagged for this sale." : "No matching purchase bill is available."}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {showWarehouseLoadingModal && (
        <div style={modalOverlayStyle}>
          <div style={{ ...paymentAdjustModalStyle, width: "min(1120px, 96vw)", maxHeight: "92vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <div><h3 style={{ margin: 0 }}>Warehouse Loading Entry</h3><div style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>Record one physical loading and tag the existing Sale Bills for each buyer.</div></div>
              <button type="button" onClick={() => setShowWarehouseLoadingModal(false)} style={{ ...btnAction, background: "#64748b" }}>Close</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>Date<input type="date" value={warehouseLoadingForm.date} onChange={(e) => setWarehouseLoadingForm((p) => ({ ...p, date: e.target.value }))} style={inp} /></label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>Warehouse<select value={warehouseLoadingForm.warehouse_id} onChange={(e) => setWarehouseLoadingForm((p) => ({ ...p, warehouse_id: e.target.value }))} style={inp}><option value="">Select Warehouse</option>{warehouses.map((item) => <option key={item.id || item._id} value={item.id || item._id}>{item.name}</option>)}</select></label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>Product<select value={warehouseLoadingForm.product_id} onChange={(e) => setWarehouseLoadingForm((p) => ({ ...p, product_id: e.target.value }))} style={inp}><option value="">Select Product</option>{products.map((item) => <option key={item.id || item._id} value={item.id || item._id}>{item.name}</option>)}</select></label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>Lorry No<input value={warehouseLoadingForm.lorry_no} onChange={(e) => setWarehouseLoadingForm((p) => ({ ...p, lorry_no: e.target.value }))} style={inp} /></label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>Loading Qty<input type="number" min="0" step="0.0001" value={warehouseLoadingForm.loading_qty} onChange={(e) => setWarehouseLoadingForm((p) => ({ ...p, loading_qty: e.target.value }))} style={inp} /></label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>Narration<input value={warehouseLoadingForm.description} onChange={(e) => setWarehouseLoadingForm((p) => ({ ...p, description: e.target.value }))} style={inp} /></label>
            </div>
            <div style={{ marginTop: 16, display: "grid", gridTemplateColumns: "minmax(280px, 1fr) minmax(320px, 1.2fr)", gap: 14 }}>
              <div style={{ border: "1px solid #dbe4ef", borderRadius: 9, padding: 12 }}>
                <strong>Search existing Sale Bills</strong>
                <input value={warehouseLoadingBillSearch} onChange={(e) => setWarehouseLoadingBillSearch(e.target.value)} placeholder="Bill number / buyer / lorry" style={{ ...inp, marginTop: 8 }} />
                <div style={{ maxHeight: 320, overflowY: "auto", marginTop: 8 }}>
                  {warehouseLoadingBills.filter((row) => (!warehouseLoadingForm.warehouse_id || String(row.warehouse_id || "") === String(warehouseLoadingForm.warehouse_id)) && (!warehouseLoadingForm.product_id || String(row.product_id || "") === String(warehouseLoadingForm.product_id))).map((row) => {
                    const id = String(row.id || row._id || "");
                    const added = warehouseLoadingAllocations.some((item) => item.sale_id === id);
                    return <div key={id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", borderBottom: "1px solid #edf2f7", padding: "8px 0", fontSize: 12 }}><span><strong>{row.voucher_no || row.bill_no || "-"}</strong> · {row.buyer_name || row.company_name || "Buyer"}<br />Qty {formatDecimal4(row.quantity || row.total_quantity || 0)}</span><button type="button" disabled={added} onClick={() => addWarehouseLoadingBill(row)} style={{ ...btnAction, padding: "4px 8px", background: added ? "#94a3b8" : "#1d4ed8" }}>{added ? "Added" : "Tag"}</button></div>;
                  })}
                  {!warehouseLoadingBills.length && <div style={{ color: "#64748b", padding: 10 }}>No untagged Sale Bills found.</div>}
                </div>
              </div>
              <div style={{ border: "1px solid #dbe4ef", borderRadius: 9, padding: 12 }}>
                <strong>Tagged Bills · Allocation Qty total {formatDecimal4(warehouseLoadingAllocations.reduce((sum, item) => sum + toNumber(item.quantity), 0))}</strong>
                <div style={{ overflowX: "auto", marginTop: 8 }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}><thead><tr><th style={th}>Bill</th><th style={th}>Buyer</th><th style={th}>Qty</th><th style={th}></th></tr></thead><tbody>
                  {warehouseLoadingAllocations.map((item) => <tr key={item.sale_id}><td style={td}>{item.voucher_no}</td><td style={td}>{item.buyer_name}</td><td style={td}>{formatDecimal4(item.quantity)}</td><td style={td}><button type="button" onClick={() => setWarehouseLoadingAllocations((current) => current.filter((row) => row.sale_id !== item.sale_id))} style={{ ...btnAction, background: "#dc2626", padding: "4px 7px" }}>Remove</button></td></tr>)}
                  {!warehouseLoadingAllocations.length && <tr><td style={td} colSpan={4}>Tag existing bills from the list.</td></tr>}
                </tbody></table></div>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}><button type="button" disabled={warehouseLoadingSaving} onClick={saveWarehouseLoading} style={btnPrimary}>{warehouseLoadingSaving ? "Saving..." : "Save Loading Entry"}</button></div>
          </div>
        </div>
      )}
      {showSaleDeductionModal && (
        <WarehouseSaleDeductionModal
          modalOverlayStyle={modalOverlayStyle}
          paymentAdjustModalStyle={paymentAdjustModalStyle}
          btnAction={btnAction}
          inp={inp}
          lbl={lbl}
          readOnlyInp={readOnlyInp}
          th={th}
          td={td}
          formData={formData}
          warehouses={warehouses}
          employees={employees}
          buyerNames={buyerNames}
          filteredConsignees={filteredConsignees}
          selectedLocationName={selectedLocationName}
          selectedSalePassBill={selectedSalePassBill}
          saleDispatchQty={saleDispatchQty}
          saleUnloadingQty={saleUnloadingQty}
          saleTotalQtyPreview={saleTotalQtyPreview}
          selectedSalePassJourneyRows={selectedSalePassJourneyRows}
          selectedSalePassJourneyRemainingQty={selectedSalePassJourneyRemainingQty}
          saleVoucherPassBills={saleVoucherPassBills}
          salePassBillsLoading={salePassBillsLoading}
          saleBillSearch={saleBillSearch}
          setSaleBillSearch={setSaleBillSearch}
          journeyTemplateId={journeyTemplateId}
          setJourneyTemplateId={setJourneyTemplateId}
          editId={editId}
          setShowSaleDeductionModal={setShowSaleDeductionModal}
          handleChange={handleChange}
          renderAccountSelect={renderAccountSelect}
          openSaleJourneyReport={openSaleJourneyReport}
          applyAddQty={applyAddQty}
          applyJourneyTemplate={applyJourneyTemplate}
          getBuyerName={getBuyerName}
          getJourneySourceLabel={getJourneySourceLabel}
          formatLedgerDate={formatLedgerDate}
          formatDecimal4={formatDecimal4}
          formatMoney={formatMoney}
          toNumber={toNumber}
          selectSaleVoucherForPass={selectSaleVoucherForPass}
          saveSaleVoucherPass={saveSaleVoucherPass}
          saleQualityDeduction={saleQualityDeduction}
          saleTransportCharge={saleTransportCharge}
          saleAdditionalAmount={saleAdditionalAmount}
          saleCashDiscountAmount={saleCashDiscountAmount}
          saleBillAmountFromData={saleBillAmountFromData}
          tdsEligible={false}
          autoTdsAmount={0}
          saleRemainingQty={saleRemainingQty}
          saleShortageQty={saleShortageQty}
          saleShortageAmount={saleShortageAmount}
          saleNetReceivablePreview={saleNetReceivablePreview}
        />
      )}
      {showSaleAdjustedModal && (
        <div style={modalOverlayStyle}>
          <div style={paymentAdjustModalStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div>
                <h3 style={{ margin: 0 }}>Adjusted Sale Vouchers</h3>
                <div style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>
                  Press F5 to open adjusted sale items or select a row to edit its voucher.
                </div>
              </div>
              <button type="button" onClick={() => setShowSaleAdjustedModal(false)} style={{ ...btnAction, background: "#64748b" }}>
                Close
              </button>
            </div>

            <div style={{ ...tableCard, maxHeight: 420, overflow: "auto", marginTop: 12 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={reportHeaderRowStyle}>
                    <th style={th}>Bill</th>
                    <th style={th}>Date</th>
                    <th style={th}>Lorry</th>
                    <th style={th}>Buyer</th>
                    <th style={th}>Consignee</th>
                    <th style={th}>Qty</th>
                    <th style={th}>Rate</th>
                    <th style={th}>Claim</th>
                    <th style={th}>Deduction</th>
                    <th style={th}>TDS</th>
                    <th style={th}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {saleAdjustedBills.map((row, index) => {
                    const rowId = row.id || row._id;
                    return (
                      <tr key={rowId} style={{ background: index % 2 ? "#f8fafc" : "#fff" }}>
                        <td style={td}>{row.voucher_no || "-"}</td>
                        <td style={td}>{row.date || "-"}</td>
                        <td style={td}>{row.lorry_no || row.reference_id || "-"}</td>
                        <td style={td}>{getBuyerName(row)}</td>
                        <td style={td}>{row.consignee_name || "-"}</td>
                        <td style={td}>{formatDecimal4(row.quantity || row.unloading_qty || 0)}</td>
                        <td style={td}>{formatMoney(row.rate || 0)}</td>
                        <td style={td}>{formatMoney(row.claim_amount || 0)}</td>
                        <td style={td}>{formatMoney(row.other_deduction || row.adjustment_amount || 0)}</td>
                        <td style={td}>{formatMoney(row.tds_amount || 0)}</td>
                        <td style={td}>
                          <button
                            type="button"
                            onClick={() => {
                              setShowSaleAdjustedModal(false);
                              handleEditVoucher(rowId);
                            }}
                            style={{ ...btnAction, background: "#2563eb" }}
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {saleAdjustedBills.length === 0 && (
                    <tr>
                      <td colSpan={11} style={{ ...td, textAlign: "center", padding: 18 }}>
                        No adjusted sale vouchers found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {stockDrilldown && (
        <div style={modalOverlayStyle}>
          <div style={stockDrilldownModalStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0 }}>{stockDrilldownTitle}</h3>
                <div style={{ color: "#475569", fontSize: 13, marginTop: 5 }}>
                  {getWarehouseName(stockDrilldown.item)} | {getAccountName(stockDrilldown.item)} | {getProductName(stockDrilldown.item)}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <button type="button" onClick={downloadStockDrilldownPdf} style={{ ...btnAction, background: "#0f766e" }}>
                  PDF
                </button>
                <button type="button" onClick={() => setStockDrilldown(null)} style={{ ...btnAction, background: "#64748b" }}>
                  Close
                </button>
              </div>
            </div>

            <div style={stockSummaryGridStyle}>
              {isStockDrilldownSale ? null : (
                <div style={stockMetricStyle}><span>Purchase / Inward Qty</span><strong>{formatDecimal4(stockDrilldownTotals.inward_qty || 0)}</strong></div>
              )}
              {isStockDrilldownPurchase ? null : (
                <div style={stockMetricStyle}><span>Sale / Outward Qty</span><strong>{formatDecimal4(stockDrilldownTotals.outward_qty || 0)}</strong></div>
              )}
              <div style={stockMetricStyle}><span>{isStockDrilldownCombined ? "Stock Qty" : "Balance Qty"}</span><strong>{formatDecimal4(stockDrilldownTotals.balance_qty || 0)}</strong></div>
              <div style={stockMetricStyle}><span>Purchase Avg Rate</span><strong>{formatMoney(stockDrilldownTotals.avg_rate || 0)}</strong></div>
              <div style={stockMetricStyle}><span>Stock Amount</span><strong>{formatMoney(stockDrilldownTotals.stock_value || 0)}</strong></div>
            </div>

            <div style={stockFilterBarStyle}>
              <Field label="From Date">
                <input
                  type="date"
                  value={stockDrilldownFromDate}
                  onChange={(event) => setStockDrilldownFromDate(event.target.value)}
                  style={inp}
                />
              </Field>
              <Field label="To Date">
                <input
                  type="date"
                  value={stockDrilldownToDate}
                  onChange={(event) => setStockDrilldownToDate(event.target.value)}
                  style={inp}
                />
              </Field>
              <button
                type="button"
                onClick={() => {
                  setStockDrilldownFromDate("");
                  setStockDrilldownToDate("");
                }}
                style={{ ...btnAction, background: "#475569", alignSelf: "end", minHeight: 38 }}
              >
                Reset Filter
              </button>
            </div>

            {stockDrilldown.loading && (
              <div role="status" style={{ marginTop: 12, padding: 10, color: "#475569", background: "#f8fafc", borderRadius: 8 }}>
                Loading stock details…
              </div>
            )}

            <div style={{ ...tableCard, maxHeight: "66vh", marginTop: 14 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={reportHeaderRowStyle}>
                    <th style={th}>Date</th>
                    <th style={th}>Type</th>
                    <th style={th}>Voucher No</th>
                    <th style={th}>Party</th>
                    {isStockDrilldownSale ? null : (
                      <>
                        <th style={th}>Inward Qty</th>
                        <th style={th}>In Rate</th>
                        <th style={th}>In Value</th>
                      </>
                    )}
                    {isStockDrilldownPurchase ? null : (
                      <>
                        <th style={th}>Outward Qty</th>
                        <th style={th}>Out Rate</th>
                        <th style={th}>Out Value</th>
                      </>
                    )}
                    <th style={th}>{isStockDrilldownCombined ? "Stock Qty" : "Balance Qty"}</th>
                    <th style={th}>Purchase Avg Rate</th>
                    <th style={th}>Stock Value</th>
                  </tr>
                </thead>
                <tbody>
                  {stockDrilldownRows.map((row, index) => (
                    <tr key={`${row.type}-${row.voucher_no || index}-${index}`} style={{ background: index % 2 ? "#f8fafc" : "#fff" }}>
                      <td style={td}>{formatLedgerDate(row.date)}</td>
                      <td style={{ ...td, fontWeight: 700, color: row.type === "Purchase" ? "#0f766e" : "#b45309" }}>{row.type}</td>
                      <td style={td}>{row.voucher_no || "-"}</td>
                      <td style={td}>{row.party_name || "-"}</td>
                      {isStockDrilldownSale ? null : (
                        <>
                          <td style={td}>{row.inward_qty ? formatDecimal4(row.inward_qty) : ""}</td>
                          <td style={td}>{row.inward_rate ? formatMoney(row.inward_rate) : ""}</td>
                          <td style={td}>{row.inward_amount ? formatMoney(row.inward_amount) : ""}</td>
                        </>
                      )}
                      {isStockDrilldownPurchase ? null : (
                        <>
                          <td style={td}>{row.outward_qty ? formatDecimal4(row.outward_qty) : ""}</td>
                          <td style={td}>{row.outward_rate ? formatMoney(row.outward_rate) : ""}</td>
                          <td style={td}>{row.outward_amount ? formatMoney(row.outward_amount) : ""}</td>
                        </>
                      )}
                      <td style={{ ...td, fontWeight: 800 }}>{formatDecimal4(row.balance_qty || 0)}</td>
                      <td style={td}>{formatMoney(row.day_avg_rate || 0)}</td>
                      <td style={{ ...td, fontWeight: 800 }}>{formatMoney(row.stock_value || 0)}</td>
                    </tr>
                  ))}
                  {stockDrilldownRows.length === 0 && (
                    <tr><td colSpan={isStockDrilldownCombined ? 13 : 10} style={{ ...td, textAlign: "center", padding: 20 }}>No stock detail available.</td></tr>
                  )}
                </tbody>
                {stockDrilldownRows.length > 0 && (
                  <tfoot>
                    <tr style={{ background: "#f1f5f9", fontWeight: 800 }}>
                      <td style={td} colSpan={4}>Total</td>
                      {isStockDrilldownSale ? null : (
                        <>
                          <td style={td}>{formatDecimal4(stockDrilldownTotals.inward_qty)}</td>
                          <td style={td}></td>
                          <td style={td}>{formatMoney(stockDrilldownTotals.inward_amount)}</td>
                        </>
                      )}
                      {isStockDrilldownPurchase ? null : (
                        <>
                          <td style={td}>{formatDecimal4(stockDrilldownTotals.outward_qty)}</td>
                          <td style={td}></td>
                          <td style={td}>{formatMoney(stockDrilldownTotals.outward_amount)}</td>
                        </>
                      )}
                      <td style={td}>{formatDecimal4(stockDrilldownTotals.balance_qty)}</td>
                      <td style={td}>{formatMoney(stockDrilldownTotals.avg_rate)}</td>
                      <td style={td}>{formatMoney(stockDrilldownTotals.stock_value)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}      {showPurchasePreview && (isPurchaseVoucher || purchasePreviewRow) && (
        <WarehousePurchasePreviewModal
          modalOverlayStyle={modalOverlayStyle}
          paymentAdjustModalStyle={paymentAdjustModalStyle}
          btnAction={btnAction}
          btnPrimary={btnPrimary}
          reportHeaderRowStyle={reportHeaderRowStyle}
          th={th}
          td={td}
          purchasePreviewRow={purchasePreviewRow}
          purchasePreviewLoading={purchasePreviewLoading}
          purchaseReportRows={purchaseReportRows}
          currentPurchasePreviewIndex={currentPurchasePreviewIndex}
          navigatePurchasePreview={navigatePurchasePreview}
          handleEditPurchaseReport={handleEditPurchaseReport}
          handleDownloadPurchasePdf={handleDownloadPurchasePdfFromPreview}
          setShowPurchasePreview={setShowPurchasePreview}
          setPurchasePreviewRow={setPurchasePreviewRow}
          setPurchasePreviewOpenedFromLedger={setPurchasePreviewOpenedFromLedger}
          loading={loading}
          saveVoucher={saveVoucher}
          getPurchasePreviewData={getPurchasePreviewData}
          getPurchasePreviewDataForRow={getPurchasePreviewDataForRow}
          formData={formData}
          formatMoney={formatMoney}
        />
      )}
      {showSalePreview && salePreviewRow && (
        <WarehouseSalePreviewModal
          modalOverlayStyle={modalOverlayStyle}
          paymentAdjustModalStyle={paymentAdjustModalStyle}
          btnAction={btnAction}
          btnPrimary={btnPrimary}
          reportHeaderRowStyle={reportHeaderRowStyle}
          th={th}
          td={td}
          salePreviewRow={salePreviewRow}
          salePreviewSummary={salePreviewSummary}
          saleTransportMode={saleTransportMode}
          saleTransportManualAmount={saleTransportManualAmount}
          setSaleTransportMode={setSaleTransportMode}
          setSaleTransportManualAmount={setSaleTransportManualAmount}
          setShowSalePreview={setShowSalePreview}
          setSalePreviewRow={setSalePreviewRow}
          setSalePreviewSummary={setSalePreviewSummary}
          setLoading={setLoading}
          loading={loading}
          activeTab={activeTab}
          loadReport={loadReport}
          loadVouchers={loadVouchers}
          formatMoney={formatMoney}
          formatDecimal4={formatDecimal4}
          toNumber={toNumber}
          getSalePreviewDataForRow={getSalePreviewDataForRow}
          axios={API}
          onOpenPurchaseTagging={() => openSalePurchaseTagging(salePreviewRow)}
        />
      )}
      </div>
    </>
  );
}

function SearchableSelect({ label, value, options, onChange, placeholder = "Select", disabled = false, inlineSearch = false }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef(null);

  const normalizedOptions = useMemo(
    () =>
      (options || []).map((option) => ({
        ...option,
        value: String(option?.value ?? "").trim(),
        label: String(option?.label ?? "").trim(),
      })),
    [options]
  );

  const selectedOption = useMemo(
    () => normalizedOptions.find((option) => String(option.value) === String(value)),
    [normalizedOptions, value]
  );

  useEffect(() => {
    if (!open && selectedOption && inlineSearch) setSearch(selectedOption.label);
    if (!value && inlineSearch && !open) setSearch("");
  }, [inlineSearch, open, selectedOption, value]);

  const filteredOptions = useMemo(() => {
    const query = String(search || "").trim().toLowerCase();
    if (!query) return normalizedOptions;
    return normalizedOptions.filter((option) => option.label.toLowerCase().includes(query));
  }, [normalizedOptions, search]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (nextValue) => {
    onChange(nextValue);
    setOpen(false);
    setSearch("");
  };

  return (
    <div ref={rootRef} style={{ position: "relative", minWidth: 260, flex: "1 1 260px" }}>
      <label style={{ marginBottom: 6, display: "block", fontSize: 12, fontWeight: 700, color: "#475569" }}>{label}</label>
      {inlineSearch ? (
        <input
          type="text"
          value={open ? search : (selectedOption?.label || "")}
          disabled={disabled}
          placeholder={placeholder}
          onFocus={() => {
            if (!disabled) {
              setOpen(true);
              setSearch("");
            }
          }}
          onChange={(event) => {
            setSearch(event.target.value);
            if (!open) setOpen(true);
          }}
          style={{
            width: "100%",
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid #cbd5e1",
            background: disabled ? "#f8fafc" : "#fff",
            color: "#0f172a",
            fontSize: 14,
            boxSizing: "border-box",
            outline: "none",
          }}
        />
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          style={{
            width: "100%",
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid #cbd5e1",
            background: disabled ? "#f8fafc" : "#fff",
            textAlign: "left",
            cursor: disabled ? "not-allowed" : "pointer",
            color: selectedOption ? "#0f172a" : "#64748b",
            fontSize: 14,
            boxSizing: "border-box",
          }}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </button>
      )}
      {open && !disabled ? (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            right: 0,
            zIndex: 30,
            background: "#fff",
            border: "1px solid #dbe4ea",
            borderRadius: 12,
            boxShadow: "0 18px 40px rgba(15, 23, 42, 0.14)",
            overflow: "hidden",
          }}
        >
          {!inlineSearch && (
            <div style={{ padding: 10, borderBottom: "1px solid #e2e8f0", background: "#f8fafc" }}>
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Type to filter"
                style={{
                  width: "100%",
                  padding: "9px 10px",
                  border: "1px solid #cbd5e1",
                  borderRadius: 8,
                  fontSize: 13,
                  boxSizing: "border-box",
                }}
              />
            </div>
          )}
          <div style={{ maxHeight: 240, overflowY: "auto" }}>
            {filteredOptions.length ? (
              filteredOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleSelect(option.value)}
                  style={{
                    width: "100%",
                    display: "block",
                    textAlign: "left",
                    padding: "10px 12px",
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    color: "#0f172a",
                  }}
                >
                  {option.label}
                </button>
              ))
            ) : (
              <div style={{ padding: "10px 12px", color: "#64748b", fontSize: 13 }}>No items found</div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Field({ label, children }) {
  return <div><label style={lbl}>{label}</label>{children}</div>;
}

function SummaryInput({ label, name, value, onChange, readOnly = false }) {
  return (
    <div style={summaryBox}>
      <label style={summaryLabel}>{label}</label>
      <input
        name={name}
        type={readOnly ? "text" : "number"}
        step="0.0001"
        value={value}
        onChange={onChange}
        readOnly={readOnly}
        style={readOnly ? summaryReadOnlyInput : summaryInput}
      />
    </div>
  );
}


const paymentResponsiveCss = `
  .payment-entry-row { grid-template-columns: minmax(0, 230px) auto !important; }
  .payment-entry-row input { width: 230px !important; max-width: 100% !important; }
  @media (max-width: 700px) {
    .payment-entry-row { grid-template-columns: 1fr !important; }
    .payment-entry-row input { width: 100% !important; }
  }
`;

const headerRow = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, marginBottom: 18, flexWrap: "wrap", position: "sticky", top: 0, zIndex: 30, background: "#fff", padding: "16px 0" };
const subtitleStyle = { margin: 0, color: "#475569" };
const titleStyle = { margin: 0, fontSize: 22, color: "#0f172a" };
const tabRow = { display: "flex", gap: 10 };
const tabStyle = { border: "1px solid #cbd5e1", background: "#fff", color: "#0f172a", padding: "10px 16px", borderRadius: 8, cursor: "pointer" };
const activeTabStyle = { ...tabStyle, background: "#087a73", color: "#fff", borderColor: "#087a73" };
const voucherTypeRow = { display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" };
const voucherButtonStyle = { background: "#e2e8f0", color: "#0f172a", border: "none", padding: "8px 14px", borderRadius: 6, cursor: "pointer", fontSize: 13, fontWeight: 500 };
const activeVoucherButtonStyle = { ...voucherButtonStyle, background: "#087a73", color: "#fff" };
const card = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20, marginBottom: 18, boxShadow: "0 4px 14px rgba(15,23,42,0.06)" };
const formGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 };
const paymentHeroCard = { border: "1px solid #dbeafe", borderRadius: 16, padding: 16, background: "linear-gradient(135deg, #eef7ff 0%, #ffffff 100%)", boxShadow: "0 10px 24px rgba(37,99,235,0.08)", marginBottom: 16 };
const paymentHeroHeader = { display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" };
const paymentBadge = { display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 11px", borderRadius: 999, background: "#2563eb", color: "#fff", fontWeight: 700, fontSize: 12 };
const paymentQuickGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginTop: 12 };
const paymentQuickBox = { background: "#fff", border: "1px solid #dbeafe", borderRadius: 10, padding: 10 };

const paymentEyebrow = { fontSize: 10, textTransform: "uppercase", letterSpacing: "0.18em", color: "#0f766e", fontWeight: 800, marginBottom: 3 };
const paymentHeroTitle = { margin: "0 0 4px", fontSize: 17, color: "#0f172a" };
const paymentHeroSubtitle = { margin: 0, fontSize: 12, color: "#64748b" };
const paymentModeRow = { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 };
const paymentModeButton = { border: "1px solid #dbe4f0", background: "#fff", color: "#334155", borderRadius: 8, padding: "7px 10px", fontWeight: 700, fontSize: 11, cursor: "pointer" };
const paymentModeButtonActive = { background: "#0f766e", color: "#fff", borderColor: "#0f766e" };
const paymentSelectorGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8, marginTop: 12 };
const paymentFinancialSummary = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))", gap: 7, marginTop: 10 };
const paymentStatCard = { background: "#fff", border: "1px solid #dbe4f0", borderRadius: 9, padding: "8px 9px", minWidth: 0 };
const paymentStatLabel = { display: "block", fontSize: 10, color: "#64748b", marginBottom: 3, fontWeight: 700 };
const paymentStatValue = { display: "block", fontSize: 13, color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
const paymentDueCard = { borderColor: "#fecaca", background: "#fff7f7" };
const inp = { width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14, boxSizing: "border-box" };
const paymentEntryRow = { display: "grid", gridTemplateColumns: "minmax(0, 230px) auto", justifyContent: "start", gap: 12, alignItems: "end", marginTop: 10 };
const paymentAmountInput = { width: "230px", maxWidth: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 15, fontWeight: 700, boxSizing: "border-box", minHeight: 42 };
const paymentAdjustmentAction = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", paddingBottom: 1 };
const paymentAdjustedText = { fontSize: 11, color: "#475569", whiteSpace: "nowrap" };
const paymentSelectedBar = { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 9, padding: "7px 9px", borderRadius: 8, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: 10.5, color: "#475569" };
const readOnlyInp = { width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14, boxSizing: "border-box", background: "#f8fafc", color: "#475569" };
const btnPrimary = { background: "#2563eb", color: "#fff", border: "none", padding: "10px 18px", borderRadius: 8, cursor: "pointer", fontWeight: 600, fontSize: 14 };
const th = { padding: "10px 8px", textAlign: "left", borderBottom: "1px solid #0d5c56" };
const td = { padding: "8px", borderBottom: "1px solid #e2e8f0" };
const tableCard = { overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 10, background: "#fff" };
const ledgerSplitStyle = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: 14, alignItems: "start" };
const billWisePanelStyle = { border: "1px solid #dbe4ef", borderRadius: 10, padding: 12, background: "#f8fafc" };
const linkButtonStyle = { border: "none", background: "transparent", color: "#2563eb", cursor: "pointer", padding: 0, fontWeight: 700, textDecoration: "underline" };
const paymentDetailBoxStyle = { marginTop: 10, border: "1px solid #dbe4ef", borderRadius: 8, background: "#fff", padding: 10, maxWidth: 460 };
const paymentDetailRowStyle = { display: "grid", gridTemplateColumns: "90px 1fr auto", gap: 8, padding: "6px 0", borderBottom: "1px solid #edf2f7", fontSize: 12 };
const modalOverlayStyle = {
  position: "fixed",
  inset: 0,
  background: "rgba(15, 23, 42, 0.48)",
  zIndex: 50,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
};
const paymentAdjustModalStyle = {
  width: "min(980px, 96vw)",
  maxHeight: "90vh",
  overflow: "auto",
  background: "#fff",
  borderRadius: 8,
  border: "1px solid #cbd5e1",
  boxShadow: "0 20px 45px rgba(15, 23, 42, 0.25)",
  padding: 18,
};
const stockDrilldownModalStyle = {
  width: "min(1380px, 98vw)",
  maxHeight: "96vh",
  overflow: "auto",
  background: "#fff",
  borderRadius: 8,
  border: "1px solid #cbd5e1",
  boxShadow: "0 20px 45px rgba(15, 23, 42, 0.25)",
  padding: 20,
};
const stockSummaryGridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
  gap: 10,
};
const stockFilterBarStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
  gap: 12,
  alignItems: "end",
  marginTop: 14,
  padding: 12,
  border: "1px solid #dbe4ef",
  borderRadius: 8,
  background: "#f8fafc",
};
const stockMetricStyle = {
  border: "1px solid #dbe4ef",
  borderRadius: 6,
  background: "#f8fafc",
  padding: "10px 12px",
  display: "grid",
  gap: 5,
};
const smartInfoGridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
  gap: 8,
  marginTop: 10,
};
const smartInfoBoxStyle = {
  border: "1px solid #bbf7d0",
  borderRadius: 8,
  background: "#f0fdf4",
  padding: "8px 10px",
  display: "grid",
  gap: 4,
  color: "#14532d",
  fontSize: 12,
};
const reportHeaderRowStyle = { background: "#087a73", color: "#fff", position: "sticky", top: 0, zIndex: 1 };
const lbl = { display: "block", marginBottom: 6, fontWeight: 600, fontSize: 13, color: "#334155" };
const memoShell = { border: "1px solid #d7dee8", borderRadius: 10, padding: 18, background: "#fbfdff" };
const memoHeader = { display: "flex", justifyContent: "space-between", gap: 18, alignItems: "flex-start", borderBottom: "2px solid #ea580c", paddingBottom: 14, marginBottom: 16, flexWrap: "wrap" };
const memoTitle = { margin: 0, color: "#0b2a5b", fontSize: 28, letterSpacing: 0, fontWeight: 800 };
const memoSubTitle = { marginTop: 8, color: "#334155", fontSize: 14, fontWeight: 600 };
const memoHeaderFields = { display: "grid", gridTemplateColumns: "repeat(2, minmax(150px, 1fr))", gap: 12, minWidth: 320 };
const memoInfoGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 16 };
const memoMainGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 18 };
const memoPanel = { border: "1px solid #d7dee8", borderRadius: 8, padding: 16, background: "#fff" };
const memoPanelTitle = { background: "#0b2a5b", color: "#fff", fontWeight: 800, textTransform: "uppercase", fontSize: 13, padding: "8px 12px", borderRadius: 6, margin: "-16px -16px 14px -16px" };
const memoTable = { width: "100%", borderCollapse: "collapse", fontSize: 14 };
const memoTh = { background: "#0b2a5b", color: "#fff", padding: "10px 8px", textAlign: "left", border: "1px solid #173a70" };
const memoTd = { padding: "7px 8px", border: "1px solid #e2e8f0", verticalAlign: "middle" };
const tableInput = { width: "100%", border: "1px solid #cbd5e1", borderRadius: 6, padding: "7px 8px", boxSizing: "border-box", fontSize: 13 };
const memoBottomGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 16 };
const summaryBox = { border: "1px solid #d7dee8", borderRadius: 8, background: "#fff", overflow: "hidden" };
const summaryLabel = { display: "block", padding: "9px 10px", color: "#0b2a5b", fontSize: 12, fontWeight: 800, textTransform: "uppercase", borderBottom: "1px solid #e2e8f0" };
const summaryInput = { width: "100%", border: "none", padding: "12px 10px", color: "#ea580c", fontWeight: 800, fontSize: 15, textAlign: "center", boxSizing: "border-box" };
const summaryReadOnlyInput = { ...summaryInput, background: "#f8fafc" };
const memoTotals = { width: "min(100%, 420px)", marginLeft: "auto", border: "1px solid #d7dee8", borderRadius: 8, overflow: "hidden", background: "#fff" };
const totalLine = { display: "flex", justifyContent: "space-between", gap: 12, padding: "12px 16px", borderBottom: "1px solid #e2e8f0", color: "#0f172a", fontWeight: 700 };
const payableLine = { ...totalLine, borderBottom: "none", background: "#0b2a5b", color: "#fff" };
const btnAction = { background: "#2563eb", color: "#fff", border: "none", padding: "6px 10px", borderRadius: 4, cursor: "pointer", fontWeight: 500, fontSize: 12 };

const erpShell = {
  background: "#f5f8f7",
  border: "1px solid #b9d0cc",
  borderRadius: 4,
  padding: 8,
  color: "#111827",
  fontFamily: "Arial, Segoe UI, sans-serif",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.7)",
};
const erpTitleBar = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 12,
  marginBottom: 6,
  flexWrap: "wrap",
};
const erpTitleLeft = { display: "flex", alignItems: "center", gap: 6 };
const erpDocIcon = {
  width: 18,
  height: 18,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#087a73",
  color: "#fff",
  fontSize: 14,
  fontWeight: 800,
};
const erpTitleText = { color: "#2f542c", fontSize: 22, fontWeight: 800, lineHeight: 1 };
const erpMetaLine = { display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: "#111827", flexWrap: "wrap" };
const erpTopGrid = {
  display: "grid",
  gridTemplateColumns: "minmax(390px, 1.35fr) minmax(320px, 1.05fr) minmax(260px, 0.85fr)",
  gap: 4,
  alignItems: "stretch",
  marginBottom: 6,
};
const erpPanelWide = { border: "1px solid #c8d6d3", background: "#f7f7fb", borderRadius: 4, padding: 8 };
const erpPanelSmall = {
  border: "1px solid #c9c9d5",
  background: "#f2f2f7",
  borderRadius: 4,
  padding: 8,
  display: "grid",
  alignContent: "center",
  gap: 8,
};
const erpDocPanel = { border: "1px solid #c8d6d3", background: "#f7f7fb", borderRadius: 4, padding: 8 };
const erpRow = { display: "flex", alignItems: "center", gap: 6, minHeight: 26, marginBottom: 4 };
const erpLabel = { width: 88, fontSize: 12, color: "#111827", flex: "0 0 auto" };
const erpCheckLabel = { display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#111827" };
const erpCheck = { width: 16, height: 16, margin: 0 };
const erpInput = {
  height: 23,
  minWidth: 0,
  flex: 1,
  border: "1px solid #c9c9c9",
  background: "#fff",
  padding: "2px 6px",
  fontSize: 12,
  borderRadius: 0,
  boxSizing: "border-box",
};
const erpFocusInput = { borderColor: "#4d90fe", boxShadow: "inset 0 0 0 1px rgba(77,144,254,0.15)" };
const erpSectionLabel = { fontSize: 12, color: "#111827", margin: "3px 0 2px" };
const erpGridWrap = {
  overflowX: "auto",
  border: "1px solid #c3d8d5",
  background: "#fff",
};
const erpItemsTable = { width: "100%", minWidth: 1320, borderCollapse: "collapse", tableLayout: "fixed", fontSize: 12 };
const erpTh = {
  border: "1px solid #c3d8d5",
  background: "#e8f3f1",
  color: "#111827",
  padding: "2px 4px",
  fontWeight: 500,
  textAlign: "left",
  height: 20,
  whiteSpace: "nowrap",
};
const erpTd = {
  border: "1px solid #c3d8d5",
  background: "#fff",
  color: "#111827",
  padding: 0,
  height: 22,
  lineHeight: "20px",
  verticalAlign: "middle",
};
const erpCellInput = {
  width: "100%",
  height: 21,
  border: "none",
  background: "transparent",
  padding: "1px 4px",
  fontSize: 12,
  boxSizing: "border-box",
  outline: "none",
};
const erpReadOnlyCell = { background: "#f5f7fb", color: "#111827", fontWeight: 700 };
const erpMiddleBar = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 12,
  fontSize: 12,
  padding: "5px 2px 3px",
};
const erpBottomGrid = {
  display: "grid",
  gridTemplateColumns: "minmax(420px, 1fr) minmax(420px, 1fr)",
  gap: 10,
  alignItems: "start",
};
const erpMiniTable = { width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: 12, background: "#fff" };
const erpRemarksRow = { display: "flex", alignItems: "stretch", gap: 6, marginTop: 8 };
const erpTextarea = {
  flex: 1,
  minHeight: 48,
  border: "1px solid #c9c9c9",
  resize: "vertical",
  padding: 6,
  fontSize: 12,
  fontFamily: "Arial, Segoe UI, sans-serif",
};
const erpTotalPanel = {
  marginTop: 8,
  minHeight: 46,
  border: "1px solid #c9c9d5",
  background: "#e8f3f1",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "0 14px",
  fontWeight: 900,
  fontSize: 18,
};
const erpTotalLabel = { letterSpacing: 8, color: "#2f542c" };
const erpTotalAmount = { letterSpacing: 0, color: "#2f542c", fontSize: 30 };
