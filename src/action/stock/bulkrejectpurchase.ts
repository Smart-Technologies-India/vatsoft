"use server";

import { getCurrentUserId, getCurrentDvatId } from "@/lib/auth";
import { errorToString } from "@/utils/methods";
import { ApiResponseType, createResponse } from "@/models/response";
import prisma from "../../../prisma/database";

interface BulkRejectPurchasePayload {
  recordIds: number[];
}

type BulkRejectPurchaseResult = {
  total: number;
  success: number;
  failed: number;
};

const BulkRejectPurchase = async (
  payload: BulkRejectPurchasePayload,
): Promise<ApiResponseType<BulkRejectPurchaseResult | null>> => {
  const functionname: string = BulkRejectPurchase.name;

  try {
    const currentUserId = await getCurrentUserId();
    const currentDvatId = await getCurrentDvatId();
    if (!currentUserId || !currentDvatId) {
      return {
        status: false,
        data: null,
        message: "Not authenticated. Please login.",
        functionname: "BulkRejectPurchase",
      } as any;
    }

    if (!payload.recordIds || payload.recordIds.length === 0) {
      return createResponse({
        message: "No records to reject.",
        functionname,
        data: {
          total: 0,
          success: 0,
          failed: 0,
        },
      });
    }

    const validRecords = await prisma.daily_purchase.findMany({
      where: {
        id: { in: payload.recordIds },
        deletedAt: null,
        deletedById: null,
        status: "ACTIVE",
        is_accept: false,
        seller_tin_number: {
          OR: [
            { tin_number: { startsWith: "25" } },
            { tin_number: { startsWith: "26" } },
          ],
        },
      },
      select: {
        id: true,
        urn_number: true,
      },
    });

    if (validRecords.length === 0) {
      return createResponse({
        message: "No valid records found to reject.",
        functionname,
        data: {
          total: payload.recordIds.length,
          success: 0,
          failed: payload.recordIds.length,
        },
      });
    }

    const validRecordIds = validRecords.map((r) => r.id);
    let successCount = 0;
    let failedCount = 0;

    // Process in batches of 5 records per transaction (smaller batch to avoid timeout)
    const batchSize = 5;
    for (let i = 0; i < validRecordIds.length; i += batchSize) {
      const batch = validRecordIds.slice(i, i + batchSize);
      const batchRecords = validRecords.filter((r) => batch.includes(r.id));

      try {
        await prisma.$transaction(
          async (tx) => {
            // Get all linked sales for this batch in one query
            const linkedSaleUrns = batchRecords
              .map((r) => r.urn_number)
              .filter((urn): urn is string => Boolean(urn));

            const linkedSalesMap = new Map();
            if (linkedSaleUrns.length > 0) {
              const linkedSales = await tx.daily_sale.findMany({
                where: {
                  urn_number: { in: linkedSaleUrns },
                  deletedAt: null,
                  deletedById: null,
                  status: "ACTIVE",
                },
                select: {
                  id: true,
                  urn_number: true,
                  dvat04Id: true,
                  commodity_masterId: true,
                  quantity: true,
                },
              });
              linkedSales.forEach((sale) => {
                linkedSalesMap.set(sale.urn_number, sale);
              });
            }

            // Get all stocks for the linked sales
            const stockLookups = Array.from(linkedSalesMap.values()).map(
              (sale) => ({
                dvat04Id: sale.dvat04Id,
                commodity_masterId: sale.commodity_masterId,
              }),
            );

            const stocksMap = new Map();
            if (stockLookups.length > 0) {
              const stocks = await tx.stock.findMany({
                where: {
                  OR: stockLookups,
                  deletedAt: null,
                  deletedById: null,
                  status: "ACTIVE",
                },
              });
              stocks.forEach((stock) => {
                const key = `${stock.dvat04Id}_${stock.commodity_masterId}`;
                stocksMap.set(key, stock);
              });
            }

            // Update all stocks at once for linked sales
            for (const sale of Array.from(linkedSalesMap.values())) {
              const stockKey = `${sale.dvat04Id}_${sale.commodity_masterId}`;
              const stock = stocksMap.get(stockKey);

              if (stock) {
                await tx.stock.update({
                  where: {
                    id: stock.id,
                  },
                  data: {
                    quantity: stock.quantity + sale.quantity,
                    updatedById: currentUserId,
                  },
                });
              } else {
                await tx.stock.create({
                  data: {
                    dvat04Id: sale.dvat04Id,
                    commodity_masterId: sale.commodity_masterId,
                    quantity: sale.quantity,
                    createdById: currentUserId,
                    status: "ACTIVE",
                  },
                });
              }
            }

            // Update all returns entries for linked sales
            if (linkedSaleUrns.length > 0) {
              await tx.returns_entry.updateMany({
                where: {
                  description_of_goods: { in: linkedSaleUrns },
                  deletedAt: null,
                  status: "ACTIVE",
                },
                data: {
                  updatedById: currentUserId,
                  deletedById: currentUserId,
                  deletedAt: new Date(),
                  status: "INACTIVE",
                },
              });
            }

            // Update all linked sales
            const linkedSaleIds = Array.from(linkedSalesMap.values()).map(
              (s) => s.id,
            );
            if (linkedSaleIds.length > 0) {
              await tx.daily_sale.updateMany({
                where: {
                  id: { in: linkedSaleIds },
                },
                data: {
                  updatedById: currentUserId,
                  deletedById: currentUserId,
                  deletedAt: new Date(),
                  status: "INACTIVE",
                },
              });
            }

            // Update all returns entries for purchases
            const purchaseUrns = batchRecords
              .map((r) => r.urn_number)
              .filter((urn): urn is string => Boolean(urn));
            if (purchaseUrns.length > 0) {
              await tx.returns_entry.updateMany({
                where: {
                  description_of_goods: { in: purchaseUrns },
                  deletedAt: null,
                  status: "ACTIVE",
                },
                data: {
                  updatedById: currentUserId,
                  deletedById: currentUserId,
                  deletedAt: new Date(),
                  status: "INACTIVE",
                },
              });
            }

            // Finally, reject all purchases in this batch
            await tx.daily_purchase.updateMany({
              where: {
                id: { in: batch },
              },
              data: {
                updatedById: currentUserId,
                deletedById: currentUserId,
                deletedAt: new Date(),
                status: "INACTIVE",
              },
            });
          },
          { timeout: 30000 }, // 30 second timeout
        );

        successCount += batch.length;
      } catch (error) {
        failedCount += batch.length;
      }
    }

    return createResponse({
      message: "Batch purchase rejection completed.",
      functionname,
      data: {
        total: validRecordIds.length,
        success: successCount,
        failed: failedCount,
      },
    });
  } catch (e) {
    return createResponse({
      message: errorToString(e),
      functionname,
    });
  }
};

export default BulkRejectPurchase;
