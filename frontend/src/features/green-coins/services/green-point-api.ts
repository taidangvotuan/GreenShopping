import { apiRequest } from '../../../shared/lib/api-client';
import type {
  ActiveGreenPointRule,
  GreenPointHistory,
  GreenPointRule,
  GreenPointRuleVersion,
  GreenPointSummary,
  GreenPointTransactionType,
} from '../types';

export const greenPointKey = ['green-coins'] as const;

export const greenPointApi = {
  balance: () => apiRequest<{ balance: string }>('get', '/users/me/green-coins'),
  history: (page: number, type?: GreenPointTransactionType) =>
    apiRequest<GreenPointHistory>(
      'get',
      `/me/green-points?page=${page}&pageSize=15${type ? `&type=${type}` : ''}`,
    ),
  activeRule: () => apiRequest<ActiveGreenPointRule>('get', '/green-points/rules/active'),
  rules: () => apiRequest<GreenPointRuleVersion[]>('get', '/green-points/rules'),
  publishRule: (input: Omit<GreenPointRule, 'id' | 'version'>) =>
    apiRequest<GreenPointRuleVersion>('put', '/green-points/rules', input),
  summary: () => apiRequest<GreenPointSummary>('get', '/green-points/summary'),
};
