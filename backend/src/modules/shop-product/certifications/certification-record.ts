import type { Prisma } from '../../../generated/prisma/client';

export const certificateRecordSelect = {
  id: true,
  productId: true,
  certificationId: true,
  certificateNumber: true,
  issuedAt: true,
  expiresAt: true,
  documentUrl: true,
  verificationStatus: true,
  reviewNote: true,
  versionNo: true,
  submittedAt: true,
  verifiedAt: true,
  product: { select: { name: true, shop: { select: { name: true } } } },
  certification: { select: { name: true, issuer: true } },
} as const satisfies Prisma.ProductCertificationSelect;

export function toCertificationRecord({
  product,
  certification,
  issuedAt,
  expiresAt,
  ...fields
}: Prisma.ProductCertificationGetPayload<{
  select: typeof certificateRecordSelect;
}>) {
  return {
    ...fields,
    name: certification.name,
    issuer: certification.issuer,
    productName: product.name,
    shopName: product.shop.name,
    issuedAt: issuedAt.toISOString().slice(0, 10),
    expiresAt: expiresAt.toISOString().slice(0, 10),
    documentType:
      fields.documentUrl === null ? ('PDF' as const) : ('URL' as const),
  };
}
