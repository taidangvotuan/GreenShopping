import { apiRequest } from '../../../shared/lib/api-client';
import type { CategoryInput, CategoryNode } from '../types';

/** UC-10 — GET /categories công khai; còn lại chỉ STAFF/ADMIN. */
export const categoryApi = {
  tree: () => apiRequest<CategoryNode[]>('get', '/categories'),
  manage: () => apiRequest<CategoryNode[]>('get', '/categories/manage'),
  create: (input: CategoryInput) => apiRequest<CategoryNode>('post', '/categories', input),
  update: (id: string, input: CategoryInput) => apiRequest<CategoryNode>('patch', `/categories/${id}`, input),
  remove: (id: string) => apiRequest<{ id: string }>('delete', `/categories/${id}`),
};
