import { useQuery } from '@tanstack/react-query';
import api from './client';
import { SettlementRecord } from './settlements';

export interface PartnerBalance {
  memberId: string;
  memberName: string;
  invested: number;
  paidPersonally: number;
  reimbursed: number;
  stillOwed: number;
  isOverpaid: boolean;
}

export interface EstimatedRevenueBalance {
  label: string;
  totalSales: number;
  businessPaidExpenses: number;
  totalReimbursed: number;
  estimatedBalance: number;
  note: string;
}

export interface PartnersSummary {
  totalSales: number;
  totalExpenses: number;
  netProfitLoss: number;
  isProfit: boolean;
  totalInvestment: number;
  remainingToPayback: number;
  profitAfterPayback: number;
  currentAmount: number;
  totalStillOwed: number;
  currentAmountAfterPartnerDues: number;
  currentAmountAfterPayback: number;
}

export interface PaymentBalanceMethod {
  sales: number;
  expenses: number;
  currentAmount: number;
}

export interface PartnersPaymentBalances {
  cash: PaymentBalanceMethod;
  upi: PaymentBalanceMethod;
  totalReimbursed: number;
  combinedAfterSettlements: number;
}

export interface PartnersDashboardResponse {
  summary?: PartnersSummary;
  paymentBalances?: PartnersPaymentBalances;
  payback: {
    ratio: number;
    percentage: number;
    netAllTime: number;
    totalInvestment: number;
    remainingToPayback?: number;
    profitAfterPayback?: number;
  };
  partners: PartnerBalance[];
  estimatedRevenueBalance: EstimatedRevenueBalance;
  settlements: SettlementRecord[];
}

export function usePartnersDashboard() {
  return useQuery<PartnersDashboardResponse>({
    queryKey: ['partners'],
    queryFn: async () => {
      const res: any = await api.get('/partners');
      return res;
    },
  });
}
