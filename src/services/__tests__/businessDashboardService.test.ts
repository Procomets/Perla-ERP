import {
  BusinessDashboardService,
  DashboardDataset,
  createDefaultDashboardFilters,
  getPreviousPeriodRange
} from '../businessDashboardService';

export async function runDashboardTests() {
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}${detail ? ' - ' + detail : ''}`);
      failed++;
    }
  }

  const dataset: DashboardDataset = {
    invoices: [
      {
        id: 'inv1',
        invoiceId: 'inv1',
        invoiceNo: 'PTP/2026-27/001',
        financialYear: '2026-27',
        invoiceDate: '2026-05-10',
        poNumber: 'PO-001',
        styleNo: 'ST-10',
        customerId: 'c1',
        customerSnapshot: {
          companyName: 'Alpha Apparels',
          address: '',
          city: 'Chennai',
          state: 'TN',
          stateCode: '33',
          gstin: ''
        },
        lines: [],
        currency: 'INR',
        subtotal: 80000,
        totalCgst: 4000,
        totalSgst: 4000,
        totalIgst: 0,
        roundOff: 0,
        finalTotal: 100000,
        amountInWords: '',
        status: 'finalized',
        payments: [
          {
            paymentId: 'pay_1',
            date: '2026-05-12',
            amount: 40000,
            mode: 'Bank Transfer',
            recordedBy: 'u1',
            recordedByName: 'Admin',
            recordedAt: '2026-05-12T10:00:00Z'
          },
          // Duplicate paymentId must not be counted twice
          {
            paymentId: 'pay_1',
            date: '2026-05-12',
            amount: 40000,
            mode: 'Bank Transfer',
            recordedBy: 'u1',
            recordedByName: 'Admin',
            recordedAt: '2026-05-12T10:00:00Z'
          }
        ],
        createdAt: '2026-05-10T09:00:00Z',
        createdBy: 'u1'
      },
      {
        id: 'inv2',
        invoiceId: 'inv2',
        invoiceNo: 'PTP/2026-27/002',
        financialYear: '2026-27',
        invoiceDate: '2026-05-11',
        poNumber: 'PO-001',
        styleNo: 'ST-10',
        customerId: 'c1',
        customerSnapshot: {
          companyName: 'Alpha Apparels',
          address: '',
          city: 'Chennai',
          state: 'TN',
          stateCode: '33',
          gstin: ''
        },
        lines: [],
        currency: 'INR',
        subtotal: 50000,
        totalCgst: 0,
        totalSgst: 0,
        totalIgst: 0,
        roundOff: 0,
        finalTotal: 50000,
        amountInWords: '',
        status: 'cancelled', // Cancelled invoice MUST be excluded
        createdAt: '2026-05-11T09:00:00Z',
        createdBy: 'u1'
      },
      {
        id: 'inv3',
        invoiceId: 'inv3',
        invoiceNo: 'PTP/2026-27/003',
        financialYear: '2026-27',
        invoiceDate: '2026-04-15', // Previous period
        poNumber: 'PO-000',
        styleNo: 'ST-09',
        customerId: 'c1',
        customerSnapshot: {
          companyName: 'Alpha Apparels',
          address: '',
          city: 'Chennai',
          state: 'TN',
          stateCode: '33',
          gstin: ''
        },
        lines: [],
        currency: 'INR',
        subtotal: 50000,
        totalCgst: 0,
        totalSgst: 0,
        totalIgst: 0,
        roundOff: 0,
        finalTotal: 50000,
        amountInWords: '',
        status: 'finalized',
        paidAmount: 50000,
        createdAt: '2026-04-15T09:00:00Z',
        createdBy: 'u1'
      }
    ],
    sampleInvoices: [],
    purchaseOrders: [
      {
        id: 'po1',
        poId: 'po1',
        poNumber: 'PO-001',
        customerId: 'c1',
        customerName: 'Alpha Apparels',
        processCategory: 'Washing',
        styleNo: 'ST-10',
        itemName: 'Denim Jeans',
        orderDate: '2026-05-05',
        colourLines: [],
        lines: [],
        totalQtyByUnit: { piece: 1000 },
        totalQuantity: 1000,
        totalAmount: 250000, // PO pipeline, MUST NOT count as income
        currency: 'INR',
        status: 'Approved',
        revision: 1,
        schemaVersion: 2,
        createdBy: 'u1',
        createdAt: '2026-05-05T08:00:00Z'
      }
    ],
    purchases: [
      {
        id: 'p1',
        purchaseNumber: 'PUR-001',
        purchaseDate: '2026-05-08',
        purchaseType: 'Firewood',
        vendorId: 'v1',
        vendorName: 'Wood Traders',
        supplierInvoiceNo: 'WT-1',
        lines: [],
        totalQuantity: 5,
        grandTotal: 20000,
        status: 'Received',
        stockInwardCompleted: true,
        inwardTransactionIds: ['tx_shared_1'],
        createdBy: 'u1',
        createdByName: 'Admin',
        createdAt: '2026-05-08T10:00:00Z',
        updatedBy: 'u1',
        updatedByName: 'Admin',
        updatedAt: '2026-05-08T10:00:00Z'
      },
      {
        id: 'p2',
        purchaseNumber: 'PUR-002',
        purchaseDate: '2026-05-09',
        purchaseType: 'Chemical',
        vendorId: 'v2',
        vendorName: 'Chem Corp',
        supplierInvoiceNo: 'CC-2',
        lines: [],
        totalQuantity: 100,
        grandTotal: 10000,
        status: 'Cancelled', // Cancelled purchase excluded
        stockInwardCompleted: false,
        createdBy: 'u1',
        createdByName: 'Admin',
        createdAt: '2026-05-09T10:00:00Z',
        updatedBy: 'u1',
        updatedByName: 'Admin',
        updatedAt: '2026-05-09T10:00:00Z'
      }
    ],
    chemicalEntries: [
      {
        id: 'ce1',
        entryNumber: 'CHM-001',
        entryType: 'Purchase',
        materialType: 'chemical',
        date: '2026-05-09',
        itemId: 'i1',
        itemCode: 'CHM01',
        chemicalName: 'Acid Enzyme',
        unit: 'kg',
        quantity: 20,
        rate: 250,
        totalAmount: 5000,
        supplierName: 'Chem Corp',
        stockUpdated: true,
        createdBy: 'u1',
        createdAt: '2026-05-09T11:00:00Z'
      },
      {
        // Same stockTransactionId as PUR-001 -> deduplicated!
        id: 'ce_dup',
        entryNumber: 'WD-001',
        entryType: 'Purchase',
        materialType: 'wood',
        date: '2026-05-08',
        itemId: 'i2',
        itemCode: 'RWD01',
        chemicalName: 'Firewood',
        unit: 't',
        quantity: 5,
        rate: 4000,
        totalAmount: 20000,
        stockTransactionId: 'tx_shared_1',
        stockUpdated: true,
        createdBy: 'u1',
        createdAt: '2026-05-08T10:00:00Z'
      },
      {
        // Consumption must NOT be counted as purchase spending
        id: 'ce_cons',
        entryNumber: 'CHM-002',
        entryType: 'Consumption',
        materialType: 'chemical',
        date: '2026-05-14',
        itemId: 'i1',
        itemCode: 'CHM01',
        chemicalName: 'Acid Enzyme',
        unit: 'kg',
        quantity: 10,
        rate: 250,
        totalAmount: 2500,
        stockUpdated: true,
        createdBy: 'u1',
        createdAt: '2026-05-14T11:00:00Z'
      }
    ],
    vehicleEntries: [
      {
        id: 've1',
        entryNumber: 'VLOG-1',
        tripDate: '2026-05-11',
        vehicleId: 'v1',
        vehicleNumber: 'TN87H9298',
        typeOfVehicle: 'Tipper',
        modelMake: 'TATA',
        fuelType: 'Diesel',
        mileage: 5,
        startKm: 100,
        startTime: '08:00',
        endKm: 150,
        endTime: '09:00',
        distanceCovered: 50,
        timeTaken: '1h',
        estimatedFuelConsumed: 10,
        fuelRate: 92,
        amountSpent: 3000,
        expenseCategory: 'Fuel',
        driverName: 'Murugan',
        remarks: '',
        status: 'completed',
        createdBy: 'u1',
        createdByName: 'Admin',
        createdAt: '2026-05-11T09:00:00Z',
        updatedAt: '2026-05-11T09:00:00Z'
      }
    ],
    ebReadings: [
      {
        id: 'eb1',
        readingNumber: 'EB-1',
        date: '2026-05-12',
        unitType: 'PTP',
        openingReading: 1000,
        openingTime: '06:00',
        closingReading: 1200,
        closingTime: '22:00',
        totalUnits: 200,
        spendingAmountPerUnit: 10,
        totalCost: 2000,
        readingTakenBy: 'Op',
        createdAt: '2026-05-12T22:00:00Z'
      }
    ],
    ebSettings: { unitPrice: 10 },
    miscEntries: [
      {
        id: 'm1',
        entryNumber: 'MSC-1',
        date: '2026-05-13',
        description: 'Office Stationery',
        category: 'Office & Admin',
        entryType: 'expense',
        amount: 5000,
        enteredByUid: 'u1',
        enteredByName: 'Admin',
        createdAt: '2026-05-13T12:00:00Z',
        updatedAt: '2026-05-13T12:00:00Z'
      },
      {
        // Credits must NOT enter expense total
        id: 'm2',
        entryNumber: 'MSC-2',
        date: '2026-05-13',
        description: 'Scrap credit',
        entryType: 'credit',
        amount: 9000,
        enteredByUid: 'u1',
        enteredByName: 'Admin',
        createdAt: '2026-05-13T12:30:00Z',
        updatedAt: '2026-05-13T12:30:00Z'
      }
    ],
    vendors: [],
    vehicles: []
  };

  const filters = {
    ...createDefaultDashboardFilters(),
    datePreset: 'custom' as const,
    startDate: '2026-05-01',
    endDate: '2026-05-31'
  };

  const res = BusinessDashboardService.computeAnalytics(dataset, filters);

  assert(res.metrics.totalIncome === 100000, 'Finalized income excludes cancelled invoices & POs');
  assert(res.metrics.totalReceivedPayment === 40000, 'Deduplicated recorded payment = 40,000');
  assert(res.metrics.pendingPayment === 60000, 'Pending payment = 100,000 - 40,000');
  assert(res.metrics.invoiceCount === 1, 'Counts finalized invoices only');
  assert(res.metrics.totalPoAmount === 250000, 'Tracks PO pipeline separately');
  assert(
    res.metrics.totalPurchaseSpending === 25000,
    'Purchase spending deduplicates shared stockTransactionId and excludes Consumption & Cancelled'
  );
  assert(res.metrics.totalVehicleExpenses === 3000, 'Vehicle expense computed correctly');
  assert(res.metrics.totalEbExpenses === 2000 && res.metrics.ebUnitsConsumed === 200, 'EB expense & units computed');
  assert(res.metrics.totalMiscExpenses === 5000 && res.metrics.totalMiscCredits === 9000, 'Misc expenses exclude credits');
  assert(res.metrics.totalExpenses === 35000, 'Total expenses = 25000 + 3000 + 2000 + 5000');
  assert(res.metrics.netProfit === 65000, 'Net Profit = 100,000 - 35,000');
  assert(res.metrics.profitPercentage === 65, 'Profit Percentage = 65%');
  assert(res.metrics.netCashFlow === 5000, 'Net Cash Flow = 40,000 - 35,000');
  assert(res.previousMetrics?.totalIncome === 50000, 'Equivalent previous period computed accurately');

  // Zero-income division guard test
  const zeroRes = BusinessDashboardService.computeAnalytics(dataset, {
    ...filters,
    startDate: '2025-01-01',
    endDate: '2025-01-31'
  });
  assert(zeroRes.metrics.profitPercentage === 0, 'Profit percentage handles zero income without NaN');

  const prevRange = getPreviousPeriodRange('2026-05-01', '2026-05-31');
  assert(prevRange.prevStart === '2026-03-31' && prevRange.prevEnd === '2026-04-30', 'Previous 31-day span accurate');

  // Demo mode dataset load must resolve miscEntries to an iterable array
  const demoDataset = await BusinessDashboardService.loadDashboardDataset(true);
  assert(Array.isArray(demoDataset.miscEntries), 'Demo loadDashboardDataset returns array for miscEntries');
  const demoAnalytics = BusinessDashboardService.computeAnalytics(demoDataset, createDefaultDashboardFilters());
  assert(typeof demoAnalytics.metrics.totalExpenses === 'number', 'computeAnalytics runs cleanly on demo dataset');

  console.log(`Passed: ${passed}, Failed: ${failed}`);
  if (failed > 0) throw new Error(`${failed} dashboard assertion(s) failed`);
}
