"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordInvoicePayment = exports.getBusinessDashboardSummary = void 0;
const functions = require("firebase-functions");
const admin = require("firebase-admin");
const db = admin.firestore();
function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
}
function normalizeDateStr(val) {
    if (!val)
        return '';
    if (typeof val === 'string') {
        const trimmed = val.trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
            return trimmed.slice(0, 10);
        }
        const parsed = new Date(trimmed);
        if (!isNaN(parsed.getTime())) {
            return parsed.toISOString().slice(0, 10);
        }
        return '';
    }
    if (typeof val === 'object' && val !== null) {
        const anyVal = val;
        if (typeof anyVal.toDate === 'function') {
            return anyVal.toDate().toISOString().slice(0, 10);
        }
        const sec = anyVal.seconds ?? anyVal._seconds;
        if (typeof sec === 'number') {
            return new Date(sec * 1000).toISOString().slice(0, 10);
        }
    }
    return '';
}
function isInDateRange(dateStr, startDate, endDate) {
    if (!startDate && !endDate)
        return true;
    if (!dateStr)
        return false;
    if (startDate && dateStr < startDate)
        return false;
    if (endDate && dateStr > endDate)
        return false;
    return true;
}
function computePreviousRange(startDate, endDate) {
    if (!startDate || !endDate)
        return {};
    const s = new Date(`${startDate}T00:00:00Z`);
    const e = new Date(`${endDate}T00:00:00Z`);
    if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s)
        return {};
    const spanDays = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
    const prevEndDate = new Date(s.getTime() - 86400000);
    const prevStartDate = new Date(prevEndDate.getTime() - (spanDays - 1) * 86400000);
    return {
        prevStart: prevStartDate.toISOString().slice(0, 10),
        prevEnd: prevEndDate.toISOString().slice(0, 10)
    };
}
async function verifyDashboardUser(context, requireEdit = false) {
    if (!context.auth) {
        throw new functions.https.HttpsError('unauthenticated', 'Authentication required.');
    }
    const uid = context.auth.uid;
    const userDoc = await db.collection('users').doc(uid).get();
    const data = userDoc.exists ? (userDoc.data() || {}) : {};
    const role = String(context.auth.token.role || data.role || 'Supervisor');
    const designation = String(data.designation || '');
    const name = String(context.auth.token.name || data.displayName || data.name || 'Authorized User');
    const isAdmin = role.toLowerCase() === 'admin' ||
        designation.toLowerCase() === 'admin' ||
        designation.toLowerCase() === 'managing director' ||
        (Array.isArray(data.permittedModules) && data.permittedModules.includes('*'));
    if (data.active === false) {
        throw new functions.https.HttpsError('permission-denied', 'Account is deactivated.');
    }
    if (!isAdmin) {
        const permDash = data.permissions?.dashboard;
        const permInv = data.permissions?.invoices;
        const allowedRoles = ['manager', 'accountant', 'general manager'];
        const roleAllowed = allowedRoles.includes(role.toLowerCase());
        if (requireEdit) {
            const canEdit = Boolean(permInv?.edit || permDash?.edit || roleAllowed);
            if (!canEdit) {
                throw new functions.https.HttpsError('permission-denied', 'Insufficient permissions to record payments.');
            }
        }
        else {
            const canView = Boolean(permDash?.view ||
                roleAllowed ||
                (Array.isArray(data.permittedModules) && data.permittedModules.includes('dashboard')));
            if (!canView) {
                throw new functions.https.HttpsError('permission-denied', 'Dashboard access not permitted for this account.');
            }
        }
    }
    return { uid, role, name };
}
function getInvoiceReceivedAmount(inv, finalTotal) {
    if (Array.isArray(inv.payments) && inv.payments.length > 0) {
        const seenIds = new Set();
        let sum = 0;
        for (const p of inv.payments) {
            const pid = String(p?.paymentId || '');
            if (pid && seenIds.has(pid))
                continue;
            if (pid)
                seenIds.add(pid);
            sum += Number(p?.amount || 0);
        }
        return Math.min(finalTotal, round2(sum));
    }
    const paid = Number(inv.paidAmount || 0);
    return Math.min(finalTotal, Math.max(0, round2(paid)));
}
function classifyVehicleExpense(data) {
    const explicit = String(data.expenseCategory || '');
    if (explicit === 'Fuel' ||
        explicit === 'Transportation' ||
        explicit === 'Vehicle Maintenance' ||
        explicit === 'Other') {
        return explicit;
    }
    const remarks = String(data.remarks || '').toLowerCase();
    if (remarks.includes('maint') || remarks.includes('repair') || remarks.includes('service') || remarks.includes('tyre')) {
        return 'Vehicle Maintenance';
    }
    if (remarks.includes('freight') || remarks.includes('transport') || remarks.includes('toll') || remarks.includes('challan')) {
        return 'Transportation';
    }
    if (Number(data.distanceCovered || 0) > 0 || Number(data.estimatedFuelConsumed || 0) > 0) {
        return 'Fuel';
    }
    return 'Other';
}
exports.getBusinessDashboardSummary = functions.https.onCall(async (data, context) => {
    await verifyDashboardUser(context, false);
    const startDate = normalizeDateStr(data?.startDate);
    const endDate = normalizeDateStr(data?.endDate);
    const { prevStart, prevEnd } = computePreviousRange(startDate || undefined, endDate || undefined);
    const [invoicesSnap, sampleInvoicesSnap, poSnap, purchasesSnap, chemicalSnap, vehicleDailySnap, vehicleAltSnap, ebSnap, ebSettingsSnap, miscSnap] = await Promise.all([
        db.collection('invoices').get(),
        db.collection('sample_invoices').get(),
        db.collection('purchase_orders').get(),
        db.collection('raw_material_purchases').get(),
        db.collection('chemical_entries').get(),
        db.collection('vehicle_daily_entries').get(),
        db.collection('daily_expense_vehicle_monitor').get(),
        db.collection('eb_readings').get(),
        db.collection('generalSettings').doc('eb_settings').get(),
        db.collection('miscellaneous_entries').get()
    ]);
    const ebConfiguredRate = Number(ebSettingsSnap.exists ? ebSettingsSnap.data()?.unitPrice ?? 9.5 : 9.5) || 9.5;
    // Deduplicate vehicle collections cleanly
    const vehicleDocsMap = new Map();
    vehicleDailySnap.docs.forEach((d) => vehicleDocsMap.set(d.id, { id: d.id, ...d.data() }));
    vehicleAltSnap.docs.forEach((d) => {
        if (!vehicleDocsMap.has(d.id)) {
            vehicleDocsMap.set(d.id, { id: d.id, ...d.data() });
        }
    });
    const vehicleDocs = Array.from(vehicleDocsMap.values());
    // Collect stockTransactionIds owned by raw_material_purchases so chemical_entries won't double-count
    const purchaseTxnIds = new Set();
    const purchaseDocs = purchasesSnap.docs.map((d) => {
        const p = { id: d.id, ...d.data() };
        if (Array.isArray(p.inwardTransactionIds)) {
            p.inwardTransactionIds.forEach((tid) => purchaseTxnIds.add(tid));
        }
        return p;
    });
    const aggregateWindow = (winStart, winEnd) => {
        let totalInvoicedAmount = 0;
        let totalReceivedPayment = 0;
        let invoiceCount = 0;
        // Main finalized invoices
        for (const d of invoicesSnap.docs) {
            const inv = d.data();
            if (String(inv.status || '').toLowerCase() !== 'finalized')
                continue;
            const invDate = normalizeDateStr(inv.invoiceDate || inv.createdAt);
            if (!isInDateRange(invDate, winStart, winEnd))
                continue;
            const finalTotal = Number(inv.finalTotal ?? inv.grandTotal ?? 0) || 0;
            const paid = getInvoiceReceivedAmount(inv, finalTotal);
            totalInvoicedAmount += finalTotal;
            totalReceivedPayment += paid;
            invoiceCount += 1;
        }
        // Active sample invoices
        for (const d of sampleInvoicesSnap.docs) {
            const sinv = d.data();
            if (String(sinv.status || 'active').toLowerCase() === 'cancelled')
                continue;
            const invDate = normalizeDateStr(sinv.invoiceDate || sinv.createdAt);
            if (!isInDateRange(invDate, winStart, winEnd))
                continue;
            const finalTotal = Number(sinv.totalAmount ?? 0) || 0;
            const paid = getInvoiceReceivedAmount(sinv, finalTotal);
            totalInvoicedAmount += finalTotal;
            totalReceivedPayment += paid;
            invoiceCount += 1;
        }
        // Purchase orders (not counted as income)
        let totalPoAmount = 0;
        let poCount = 0;
        for (const d of poSnap.docs) {
            const po = d.data();
            if (String(po.status || '').toLowerCase() === 'cancelled')
                continue;
            const poDate = normalizeDateStr(po.orderDate || po.createdAt);
            if (!isInDateRange(poDate, winStart, winEnd))
                continue;
            totalPoAmount += Number(po.totalAmount || 0) || 0;
            poCount += 1;
        }
        // Purchase spending
        let rawMaterialPurchase = 0;
        let firewoodPurchase = 0;
        let chemicalPurchase = 0;
        let otherPurchase = 0;
        for (const p of purchaseDocs) {
            const status = String(p.status || 'Draft');
            if (status === 'Cancelled' || status === 'Draft')
                continue;
            const pDate = normalizeDateStr(p.purchaseDate || p.createdAt);
            if (!isInDateRange(pDate, winStart, winEnd))
                continue;
            const amt = Number(p.grandTotal || 0) || 0;
            const pType = String(p.purchaseType || 'Raw Material');
            if (pType === 'Firewood')
                firewoodPurchase += amt;
            else if (pType === 'Chemical')
                chemicalPurchase += amt;
            else if (pType === 'Raw Material')
                rawMaterialPurchase += amt;
            else
                otherPurchase += amt;
        }
        for (const d of chemicalSnap.docs) {
            const entry = d.data();
            if (String(entry.entryType || '') !== 'Purchase')
                continue;
            if (entry.stockTransactionId && purchaseTxnIds.has(String(entry.stockTransactionId)))
                continue;
            const eDate = normalizeDateStr(entry.date || entry.createdAt);
            if (!isInDateRange(eDate, winStart, winEnd))
                continue;
            const amt = Number(entry.totalAmount || 0) || 0;
            if (String(entry.materialType || 'chemical') === 'wood') {
                firewoodPurchase += amt;
            }
            else {
                chemicalPurchase += amt;
            }
        }
        const totalPurchaseSpending = round2(rawMaterialPurchase + firewoodPurchase + chemicalPurchase + otherPurchase);
        // Vehicle expenses
        let fuelVehicleExpense = 0;
        let transportVehicleExpense = 0;
        let maintenanceVehicleExpense = 0;
        let otherVehicleExpense = 0;
        for (const v of vehicleDocs) {
            const vDate = normalizeDateStr(v.tripDate || v.date || v.createdAt);
            if (!isInDateRange(vDate, winStart, winEnd))
                continue;
            const amt = Number(v.amountSpent || 0) || 0;
            const cat = classifyVehicleExpense(v);
            if (cat === 'Fuel')
                fuelVehicleExpense += amt;
            else if (cat === 'Transportation')
                transportVehicleExpense += amt;
            else if (cat === 'Vehicle Maintenance')
                maintenanceVehicleExpense += amt;
            else
                otherVehicleExpense += amt;
        }
        const totalVehicleExpenses = round2(fuelVehicleExpense + transportVehicleExpense + maintenanceVehicleExpense + otherVehicleExpense);
        // EB expenses
        let totalEbExpenses = 0;
        let totalEbUnits = 0;
        let earliestOpening = null;
        let latestClosing = null;
        const ebMatched = [];
        for (const d of ebSnap.docs) {
            const r = d.data();
            const rDate = normalizeDateStr(r.date || r.createdAt);
            if (!isInDateRange(rDate, winStart, winEnd))
                continue;
            const openR = Number(r.openingReading || 0) || 0;
            const closeR = Number(r.closingReading || 0) || 0;
            const units = Math.max(0, round2(r.totalUnits ?? (closeR - openR)));
            const rate = Number(r.spendingAmountPerUnit ?? r.unitRate ?? ebConfiguredRate) || ebConfiguredRate;
            const cost = round2(r.totalCost ?? (units * rate));
            totalEbUnits += units;
            totalEbExpenses += cost;
            ebMatched.push({ date: rDate, openR, closeR });
        }
        ebMatched.sort((a, b) => a.date.localeCompare(b.date));
        if (ebMatched.length > 0) {
            earliestOpening = ebMatched[0].openR;
            latestClosing = ebMatched[ebMatched.length - 1].closeR;
        }
        // Miscellaneous expenses (only entryType === 'expense', exclude credits)
        let totalMiscExpenses = 0;
        let totalMiscCredits = 0;
        for (const d of miscSnap.docs) {
            const m = d.data();
            const mDate = normalizeDateStr(m.date || m.createdAt);
            if (!isInDateRange(mDate, winStart, winEnd))
                continue;
            const amt = Number(m.amount || 0) || 0;
            if (m.entryType === 'credit') {
                totalMiscCredits += amt;
            }
            else {
                totalMiscExpenses += amt;
            }
        }
        const recognizedIncome = round2(totalInvoicedAmount);
        const receivedPayment = round2(totalReceivedPayment);
        const pendingPayment = round2(Math.max(0, recognizedIncome - receivedPayment));
        const totalExpenses = round2(totalPurchaseSpending + totalVehicleExpenses + totalEbExpenses + totalMiscExpenses);
        const netProfit = round2(recognizedIncome - totalExpenses);
        const profitPercentage = recognizedIncome > 0 ? round2((netProfit / recognizedIncome) * 100) : 0;
        const netCashFlow = round2(receivedPayment - totalExpenses);
        return {
            recognizedIncome,
            receivedPayment,
            pendingPayment,
            invoiceCount,
            totalPoAmount: round2(totalPoAmount),
            poCount,
            totalPurchaseSpending,
            purchaseBreakdown: {
                rawMaterial: round2(rawMaterialPurchase),
                firewood: round2(firewoodPurchase),
                chemical: round2(chemicalPurchase),
                other: round2(otherPurchase)
            },
            totalVehicleExpenses,
            vehicleBreakdown: {
                fuel: round2(fuelVehicleExpense),
                transportation: round2(transportVehicleExpense),
                maintenance: round2(maintenanceVehicleExpense),
                other: round2(otherVehicleExpense)
            },
            totalEbExpenses: round2(totalEbExpenses),
            ebUnitsConsumed: round2(totalEbUnits),
            ebOpeningReading: earliestOpening,
            ebClosingReading: latestClosing,
            ebConfiguredRate,
            totalMiscExpenses: round2(totalMiscExpenses),
            totalMiscCredits: round2(totalMiscCredits),
            totalExpenses,
            netProfit,
            profitPercentage,
            netCashFlow
        };
    };
    const current = aggregateWindow(startDate || undefined, endDate || undefined);
    const previous = prevStart && prevEnd ? aggregateWindow(prevStart, prevEnd) : null;
    return {
        success: true,
        computedAt: new Date().toISOString(),
        dateRange: {
            startDate: startDate || null,
            endDate: endDate || null,
            prevStart: prevStart || null,
            prevEnd: prevEnd || null
        },
        current,
        previous
    };
});
exports.recordInvoicePayment = functions.https.onCall(async (data, context) => {
    const { uid, name } = await verifyDashboardUser(context, true);
    const invoiceId = String(data?.invoiceId || '').trim();
    const isSample = Boolean(data?.isSample);
    const paymentId = String(data?.paymentId || `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    const amount = round2(Number(data?.amount || 0));
    const date = normalizeDateStr(data?.date) || new Date().toISOString().slice(0, 10);
    const mode = String(data?.mode || 'Bank Transfer');
    const reference = String(data?.reference || '').trim();
    const notes = String(data?.notes || '').trim();
    if (!invoiceId || amount <= 0) {
        throw new functions.https.HttpsError('invalid-argument', 'Valid invoiceId and positive payment amount are required.');
    }
    const collectionName = isSample ? 'sample_invoices' : 'invoices';
    const invRef = db.collection(collectionName).doc(invoiceId);
    const now = new Date().toISOString();
    const paymentRecord = {
        paymentId,
        date,
        amount,
        mode,
        reference,
        notes,
        recordedBy: uid,
        recordedByName: name,
        recordedAt: now
    };
    const result = await db.runTransaction(async (txn) => {
        const snap = await txn.get(invRef);
        if (!snap.exists) {
            throw new functions.https.HttpsError('not-found', 'Invoice not found.');
        }
        const invData = snap.data();
        const statusLower = String(invData.status || '').toLowerCase();
        if (statusLower === 'cancelled' || statusLower === 'draft') {
            throw new functions.https.HttpsError('failed-precondition', 'Cancelled or Draft invoices cannot receive payments.');
        }
        const total = Number(invData.finalTotal ?? invData.grandTotal ?? invData.totalAmount ?? 0);
        const existingPayments = Array.isArray(invData.payments) ? invData.payments : [];
        if (existingPayments.some((p) => p.paymentId === paymentId)) {
            throw new functions.https.HttpsError('already-exists', 'This payment has already been recorded.');
        }
        const existingPaid = existingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const nextPaid = round2(existingPaid + amount);
        if (nextPaid - total > 0.01) {
            throw new functions.https.HttpsError('invalid-argument', `Payment exceeds remaining balance (${round2(Math.max(0, total - existingPaid))}).`);
        }
        const paymentStatus = nextPaid >= total - 0.01 ? 'Paid' : nextPaid > 0 ? 'Partial' : 'Unpaid';
        const nextPayments = [...existingPayments, paymentRecord];
        txn.update(invRef, {
            payments: nextPayments,
            paidAmount: nextPaid,
            paymentStatus,
            updatedAt: now
        });
        if (!isSample) {
            const auditRef = db.collection('invoice_audit_logs').doc();
            txn.set(auditRef, {
                auditId: auditRef.id,
                invoiceId,
                invoiceNo: invData.invoiceNo || invoiceId,
                action: 'updated',
                userId: uid,
                userName: name,
                timestamp: now,
                summary: `Recorded payment of Rs. ${amount} (${mode}) against ${invData.invoiceNo || invoiceId}.`
            });
        }
        return { paidAmount: nextPaid, paymentStatus, payments: nextPayments };
    });
    return { success: true, ...result };
});
//# sourceMappingURL=dashboardFunctions.js.map