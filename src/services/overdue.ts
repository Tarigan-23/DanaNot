import { Borrower, BorrowerStatus, Loan, Payment } from '../types';

export interface LoanBalanceDetail {
  loan: Loan;
  totalPaid: number;
  totalPaidCash: number;
  totalPaidSavings: number;
  remaining: number;
  remainingPrincipal: number;
}

export interface ElapsedDuration {
  months: number;
  days: number;
  totalDays: number;
  label: string;
}

export interface BorrowerEvaluation {
  borrower: Borrower;
  status: BorrowerStatus;
  loans: LoanBalanceDetail[];
  unpaidLoans: LoanBalanceDetail[];
  paidLoans: LoanBalanceDetail[];
  payments: Payment[];
  earliestUnpaidLoanDate: string | null;
  latestLoanDate: string | null;
  lastPaymentDate: string | null;
  referenceDate: string | null;
  elapsedSinceReference: ElapsedDuration | null;
  isOverdue3Months: boolean;
  canRestoreToActive: boolean;
  totalPrincipal: number;
  unpaidPrincipal: number;
  remainingPrincipal: number;
  totalInterestFee: number;
  totalDue: number;
  totalPaid: number;
  totalPaidCash: number;
  totalPaidSavings: number;
  totalRemaining: number;
}

export function toLocalMidnight(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addCalendarMonths(date: Date, months: number): Date {
  const targetMonth = date.getMonth() + months;
  const year = date.getFullYear() + Math.floor(targetMonth / 12);
  const month = ((targetMonth % 12) + 12) % 12;
  const daysInTargetMonth = new Date(year, month + 1, 0).getDate();
  const day = Math.min(date.getDate(), daysInTargetMonth);
  return new Date(year, month, day);
}

export function getElapsedMonthsAndDays(refDate: Date, now: Date = new Date()): ElapsedDuration {
  const start = toLocalMidnight(refDate);
  const end = toLocalMidnight(now);

  if (end <= start) {
    return { months: 0, days: 0, totalDays: 0, label: 'Hari ini' };
  }

  let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  let anchor = addCalendarMonths(start, months);

  if (anchor > end) {
    months -= 1;
    anchor = addCalendarMonths(start, months);
  }

  const msPerDay = 1000 * 60 * 60 * 24;
  const days = Math.round((end.getTime() - anchor.getTime()) / msPerDay);
  const totalDays = Math.round((end.getTime() - start.getTime()) / msPerDay);

  let label = '';
  if (months > 0 && days > 0) {
    label = `${months} bulan ${days} hari`;
  } else if (months > 0) {
    label = `${months} bulan`;
  } else {
    label = `${days} hari`;
  }

  return { months, days, totalDays, label };
}

/**
 * Checks whether 3 full calendar months (or more) have elapsed since referenceDate.
 */
export function isThreeMonthsOrMoreAgo(referenceDate: Date, now: Date = new Date()): boolean {
  if (isNaN(referenceDate.getTime()) || isNaN(now.getTime())) return false;
  const threshold = addCalendarMonths(toLocalMidnight(referenceDate), 3);
  return toLocalMidnight(now) >= threshold;
}

/**
 * Calculates proportional remaining principal on an unpaid loan.
 * Guaranteed: 0 <= remainingPrincipal <= remaining.
 */
export function calculateRemainingPrincipalForLoan(loan: Loan, totalPaid: number): number {
  const remaining = Math.max(0, (loan.total_due || 0) - totalPaid);
  if (remaining <= 0 || !loan.total_due || loan.total_due <= 0) return 0;
  if (totalPaid <= 0) return Math.min(remaining, loan.principal_amount || 0);
  const proportional = Math.round(remaining * ((loan.principal_amount || 0) / loan.total_due));
  return Math.min(remaining, Math.max(0, proportional));
}

function parseValidDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Evaluates a single borrower's exact status and financial breakdown from raw loans & payments.
 * Pure function — does not mutate state or trigger side effects.
 */
export function evaluateBorrower(
  borrower: Borrower,
  allLoans: Loan[],
  allPayments: Payment[],
  now: Date = new Date()
): BorrowerEvaluation {
  const borrowerLoans = allLoans
    .filter((l) => l.borrower_id === borrower.id)
    .sort((a, b) => new Date(a.loan_date).getTime() - new Date(b.loan_date).getTime());

  const loanIds = new Set(borrowerLoans.map((l) => l.id));

  // All payments associated with this borrower's loans (no double-counting)
  const borrowerPayments = allPayments
    .filter((p) => loanIds.has(p.loan_id) || p.borrower_id === borrower.id)
    .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());

  const paymentsByLoanId = new Map<string, Payment[]>();
  for (const p of borrowerPayments) {
    const arr = paymentsByLoanId.get(p.loan_id) || [];
    arr.push(p);
    paymentsByLoanId.set(p.loan_id, arr);
  }

  const loanDetails: LoanBalanceDetail[] = borrowerLoans.map((loan) => {
    const loanPayments = paymentsByLoanId.get(loan.id) || [];
    const totalPaidCash = loanPayments
      .filter((p) => !p.is_savings_payment && p.payment_method !== 'Tabungan')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const totalPaidSavings = loanPayments
      .filter((p) => p.is_savings_payment || p.payment_method === 'Tabungan')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const totalPaid = totalPaidCash + totalPaidSavings;
    const remaining = Math.max(0, (loan.total_due || 0) - totalPaid);
    const remainingPrincipal = calculateRemainingPrincipalForLoan(loan, totalPaid);

    return {
      loan,
      totalPaid,
      totalPaidCash,
      totalPaidSavings,
      remaining,
      remainingPrincipal,
    };
  });

  const unpaidLoans = loanDetails.filter((ld) => ld.remaining > 0 && ld.loan.status !== 'lunas');
  const paidLoans = loanDetails.filter((ld) => ld.remaining === 0 || ld.loan.status === 'lunas');

  const totalPrincipal = loanDetails.reduce((s, ld) => s + (ld.loan.principal_amount || 0), 0);
  const unpaidPrincipal = unpaidLoans.reduce((s, ld) => s + (ld.loan.principal_amount || 0), 0);
  const remainingPrincipal = unpaidLoans.reduce((s, ld) => s + ld.remainingPrincipal, 0);
  const totalInterestFee = loanDetails.reduce((s, ld) => s + (ld.loan.interest_fee || 0), 0);
  const totalDue = loanDetails.reduce((s, ld) => s + (ld.loan.total_due || 0), 0);
  const totalPaidCash = borrowerPayments
    .filter((p) => !p.is_savings_payment && p.payment_method !== 'Tabungan')
    .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const totalPaidSavings = borrowerPayments
    .filter((p) => p.is_savings_payment || p.payment_method === 'Tabungan')
    .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const totalPaid = totalPaidCash + totalPaidSavings;
  const totalRemaining = unpaidLoans.reduce((s, ld) => s + ld.remaining, 0);

  const earliestUnpaidLoanDate = unpaidLoans.length > 0 ? unpaidLoans[0].loan.loan_date : null;
  const latestLoanDate =
    borrowerLoans.length > 0 ? borrowerLoans[borrowerLoans.length - 1].loan_date : null;
  const lastPaymentDate = borrowerPayments.length > 0 ? borrowerPayments[0].payment_date : null;

  let status: BorrowerStatus = 'active';
  let isOverdue = false;
  let referenceDateStr: string | null = null;
  let elapsedSinceReference: ElapsedDuration | null = null;

  if (borrowerLoans.length > 0 && unpaidLoans.length === 0) {
    // All loans are fully paid
    status = 'paid_off';
  } else if (unpaidLoans.length > 0) {
    // Determine reference date: latest payment date if it occurred on/after the earliest unpaid loan,
    // otherwise the earliest unpaid loan date (so paid-off old loans don't trigger overdue on a brand new loan).
    const earliestUnpaidDt = parseValidDate(earliestUnpaidLoanDate || undefined);
    const lastPayDt = parseValidDate(lastPaymentDate || undefined);

    let effectiveRefDt: Date | null = earliestUnpaidDt;
    let effectiveRefStr: string | null = earliestUnpaidLoanDate;

    if (lastPayDt && (!earliestUnpaidDt || lastPayDt.getTime() >= earliestUnpaidDt.getTime())) {
      effectiveRefDt = lastPayDt;
      effectiveRefStr = lastPaymentDate;
    }

    referenceDateStr = effectiveRefStr;

    if (effectiveRefDt) {
      elapsedSinceReference = getElapsedMonthsAndDays(effectiveRefDt, now);
      isOverdue = isThreeMonthsOrMoreAgo(effectiveRefDt, now);
    }

    status = isOverdue ? 'overdue_3_months' : 'active';
  }

  return {
    borrower,
    status,
    loans: loanDetails,
    unpaidLoans,
    paidLoans,
    payments: borrowerPayments,
    earliestUnpaidLoanDate,
    latestLoanDate,
    lastPaymentDate,
    referenceDate: referenceDateStr,
    elapsedSinceReference,
    isOverdue3Months: isOverdue,
    canRestoreToActive: !isOverdue,
    totalPrincipal,
    unpaidPrincipal,
    remainingPrincipal,
    totalInterestFee,
    totalDue,
    totalPaid,
    totalPaidCash,
    totalPaidSavings,
    totalRemaining,
  };
}
