import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from './client';

export type MemberRole = 'Admin' | 'Seller' | 'Partner';

export interface Member {
  id: string;
  name: string;
  email: string | null;
  role?: MemberRole;
}

export interface Product {
  id: string;
  name: string;
  default_price: number;
  is_active: boolean;
}

export interface Category {
  id: string;
  name: string;
}

export interface Enums {
  payment_methods: string[];
  expense_payment_methods: string[];
  expense_types: string[];
  member_roles?: MemberRole[];
}

export interface Metadata {
  members: Member[];
  products: Product[];
  categories: Category[];
  enums: Enums;
}

export function useMetadata() {
  return useQuery<Metadata>({
    queryKey: ['meta'],
    queryFn: async () => {
      const res: any = await api.get('/meta');
      return res;
    },
    staleTime: 5 * 60 * 1000, // 5 minutes cache
  });
}

export function useCreateMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; email?: string | null; role: MemberRole }) => {
      const res: any = await api.post('/members', data);
      return res.member;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta'] });
      queryClient.invalidateQueries({ queryKey: ['partners'] });
      queryClient.invalidateQueries({ queryKey: ['today'] });
      queryClient.invalidateQueries({ queryKey: ['sales-dashboard'] });
    },
  });
}

export function useUpdateMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: { name?: string; email?: string | null; role?: MemberRole };
    }) => {
      const res: any = await api.put(`/members/${id}`, data);
      return res.member;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta'] });
      queryClient.invalidateQueries({ queryKey: ['partners'] });
      queryClient.invalidateQueries({ queryKey: ['today'] });
      queryClient.invalidateQueries({ queryKey: ['sales-dashboard'] });
    },
  });
}
