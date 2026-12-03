"use server";

import { getCurrentRefineryId, getCurrentUserId } from "@/lib/auth";
import { ApiResponseType, createResponse } from "@/models/response";
import prisma from "../../../prisma/database";
import { errorToString } from "@/utils/methods";
import { parse, isValid } from "date-fns";
import CreateDailyPurchase from "../stock/createdailypuchase";
import { PURCHASE_STATUS } from "@prisma/client";

export interface DispatchPayload {
  id: number; // any row id of the invoice
  invoice_number: string;
  invoice_date: string; // dd/MM/yyyy
  vehicle_number: string;
  kilo_liter?: string;
  line_items?: Array<{
    sale_id: number;
    kilo_liter: string;
  }>;
  cstpurchase: string;
  vatDifference?: number;
  oldQuantityLitres?: number;
  newQuantityLitres?: number;
  oldTotalAmount?: number;
  newTotalAmount?: number;
}

const DispatchRefinerySale = async (
  payload: DispatchPayload,
): Promise<ApiResponseType<null>> => {
  const functionname = DispatchRefinerySale.name;

  try {
    const currentUserId = await getCurrentUserId();
    const currentRefineryId = await getCurrentRefineryId();
    if (!currentRefineryId) {
      return {
        status: false,
        data: null,
        message: "Not authenticated. Please login.",
        functionname,
      } as any;
    }

    const refinery = await prisma.refinery.findFirst({
      where: { deletedAt: null, deletedById: null, id: currentRefineryId },
    });

    if (!refinery) {
      return createResponse({
        message: "No refinery profile found.",
        functionname,
      });
    }

    const targetSale = await prisma.refinery_sale.findFirst({
      where: {
        id: payload.id,
        refineryId: refinery.id,
        deletedAt: null,
        deletedById: null,
        status: "ACTIVE",
      },
    });

    if (!targetSale) {
      return createResponse({
        message: "Invoice not found.",
        functionname,
      });
    }

    const extradata = await prisma.refinery_sale.findFirst({
      where: {
        invoice_number: payload.invoice_number,
        deletedAt: null,
        deletedById: null,
        status: "ACTIVE",
        refineryId: refinery.id,
      },
    });

    if (extradata) {
      return createResponse({
        message: "Invoice number already exists.",
        functionname,
      });
    }

    const vatPaidRows = await prisma.refinery_sale.findMany({
      where: {
        refineryId: refinery.id,
        invoice_number: targetSale.invoice_number,
        invoice_date: targetSale.invoice_date,
        seller_tin_numberId: targetSale.seller_tin_numberId,
        refinery_status: "VATPAID",
        deletedAt: null,
        deletedById: null,
        status: "ACTIVE",
      },
      orderBy: {
        id: "asc",
      },
    });

    if (vatPaidRows.length === 0) {
      return createResponse({
        message: "Invoice not found or already dispatched.",
        functionname,
      });
    }

    const parsedInvoiceDate = parse(
      payload.invoice_date,
      "dd/MM/yyyy",
      new Date(),
    );
    if (!isValid(parsedInvoiceDate)) {
      return createResponse({
        message: "Invoice date must be in dd/MM/yyyy format.",
        functionname,
      });
    }

    const dispatchRows = vatPaidRows.map((row) => ({
      saleId: row.id,
      commodityMasterId: row.commodity_masterId,
      quantity: Number(row.quantity || 0),
    }));

    if (payload.line_items && payload.line_items.length > 0) {
      const requestedById = new Map<number, number>();

      for (const item of payload.line_items) {
        const parsedKiloLiter = Number.parseFloat(item.kilo_liter);
        if (!Number.isFinite(parsedKiloLiter) || parsedKiloLiter <= 0) {
          return createResponse({
            message: "Kilo liter must be greater than 0 for each item.",
            functionname,
          });
        }

        if (requestedById.has(item.sale_id)) {
          return createResponse({
            message: "Duplicate item quantity input found.",
            functionname,
          });
        }

        requestedById.set(item.sale_id, Math.round(parsedKiloLiter * 1000));
      }

      if (requestedById.size !== vatPaidRows.length) {
        return createResponse({
          message: "Please provide Kilo Liter for all items.",
          functionname,
        });
      }

      for (const row of dispatchRows) {
        const quantity = requestedById.get(row.saleId);
        if (!quantity || quantity <= 0) {
          return createResponse({
            message: "Missing valid Kilo Liter for one or more items.",
            functionname,
          });
        }

        row.quantity = quantity;
      }
    } else {
      const parsedKiloLiter = Number.parseFloat(payload.kilo_liter || "");
      if (!Number.isFinite(parsedKiloLiter) || parsedKiloLiter <= 0) {
        return createResponse({
          message: "Kilo liter must be greater than 0.",
          functionname,
        });
      }

      const parsedLiter = parsedKiloLiter * 1000;
      const dispatchQuantity = Math.round(parsedLiter);
      const totalVatPaidQuantity = dispatchRows.reduce(
        (sum, row) => sum + Number(row.quantity || 0),
        0,
      );

      if (dispatchQuantity !== totalVatPaidQuantity) {
        return createResponse({
          message: `Kilo liter must match invoice total quantity (${(totalVatPaidQuantity / 1000).toFixed(3)} kL).`,
          functionname,
        });
      }
    }

    const totalDispatchQuantity = dispatchRows.reduce(
      (sum, row) => sum + Number(row.quantity || 0),
      0,
    );

    if (totalDispatchQuantity <= 0) {
      return createResponse({
        message: "Total dispatch quantity must be greater than 0.",
        functionname,
      });
    }

    const cstPurchaseValue = Number.parseFloat(payload.cstpurchase);
    if (!Number.isFinite(cstPurchaseValue) || cstPurchaseValue <= 0) {
      return createResponse({
        message: "CST Purchase value must be greater than 0.",
        functionname,
      });
    }

    const quantityBySaleId = new Map(
      dispatchRows.map((row) => [row.saleId, row.quantity]),
    );

    // Get seller's DVAT04 record for creating daily purchases
    const sellerDvat = await prisma.dvat04.findFirst({
      where: {
        tin_master_id: targetSale.seller_tin_numberId,
        deletedAt: null,
        deletedById: null,
        status: "APPROVED",
      },
    });

    if (!sellerDvat) {
      return createResponse({
        message: "Seller DVAT 04 not found.",
        functionname,
      });
    }

    await prisma.$transaction(async (tx) => {
      for (const row of vatPaidRows) {
        const dispatchQuantity = quantityBySaleId.get(row.id) || row.quantity;

        const oldStockAggregate = await tx.refinery_sale.aggregate({
          _sum: {
            quantity: true,
          },
          where: {
            refineryId: refinery.id,
            commodity_masterId: row.commodity_masterId,
            refinery_status: "VATPAID",
            status: "ACTIVE",
            deletedAt: null,
          },
        });

        const oldStock = Number(oldStockAggregate._sum.quantity || 0);
        const oldStockAfter = Math.max(0, oldStock - Number(row.quantity || 0));

        const updatedSale = await tx.refinery_sale.update({
          where: {
            id: row.id,
          },
          data: {
            refinery_status: "COMPLETED",
            invoice_number: payload.invoice_number,
            invoice_date: parsedInvoiceDate,
            vehicle_number: payload.vehicle_number,
            cst_purchase: payload.cstpurchase,
            updatedById: currentUserId,
            updatedAt: new Date(),
            quantity: dispatchQuantity,
          },
        });

        await tx.refinery_sale_change_log.create({
          data: {
            refinery_sale_id: row.id,
            old_refinery_id: refinery.id,
            new_refinery_id: refinery.id,
            old_stock: oldStock,
            new_stock: oldStock,
            old_stock_after: oldStockAfter,
            new_stock_after: oldStockAfter,
            commodity_master_id: row.commodity_masterId,
            seller_tin_number_id: row.seller_tin_numberId,
            invoice_number: row.invoice_number,
            invoice_date: row.invoice_date,
            quantity: Number(dispatchQuantity || 0),
            amount_unit: row.amount_unit,
            refinery_status_before: row.refinery_status,
            refinery_status_after: updatedSale.refinery_status,
            change_source: "DISPATCH_STOCK_CHANGE",
            createdById: currentUserId,
          },
        });
      }
    });

    const taxRate = 2; // CST tax rate in percentage

    let remainingCst = cstPurchaseValue;
    for (let index = 0; index < dispatchRows.length; index += 1) {
      const row = dispatchRows[index];
      const rowQuantity = Number(row.quantity || 0);
      const rowShare = rowQuantity / totalDispatchQuantity;

      const rowCstTotal =
        index === vatPaidRows.length - 1
          ? remainingCst
          : Number((cstPurchaseValue * rowShare).toFixed(2));

      remainingCst = Number((remainingCst - rowCstTotal).toFixed(2));

      const rowAmount = Number((rowCstTotal / (1 + taxRate / 100)).toFixed(2));
      const rowVatAmount = Number((rowCstTotal - rowAmount).toFixed(2));
      const rowAmountUnit = Number((rowCstTotal / rowQuantity).toFixed(2));

      const stockResponse = await CreateDailyPurchase({
        amount_unit: rowAmountUnit.toFixed(2),
        invoice_date: parsedInvoiceDate,
        invoice_number: payload.invoice_number,
        dvatid: sellerDvat.id,
        quantity: rowQuantity,
        vatamount: rowVatAmount.toFixed(2),
        commodityid: row.commodityMasterId,
        tax_percent: "2",
        seller_tin_id: refinery.tin_master_id,
        amount: rowAmount.toFixed(2),
        against_cfrom: true,
        is_against_fform: false,
        is_against_hform: false,
        is_against_iform: false,
        is_against_e1form: false,
        is_export: false,
        is_accept: true,
        payment_status: PURCHASE_STATUS.PAID,
      });

      if (!stockResponse.status) {
        return createResponse({
          functionname,
          message: `Failed to create daily purchase record: ${stockResponse.message}`,
        });
      }
    }

    // Update wallet and create wallet_history entry if VAT difference is provided
    if (payload.vatDifference !== undefined && payload.vatDifference !== 0) {
      const currentWallet = Number(sellerDvat.wallet || "0");
      const newWallet = currentWallet + payload.vatDifference;

      const is_exist_payment = await prisma.wallet_history.findFirst({
        where: {
          dvatId: sellerDvat.id,
          invoice_number: payload.invoice_number,
          status: "ACTIVE",
        },
      });

      if (is_exist_payment) {
        // Update DVAT04 wallet
        await prisma.dvat04.update({
          where: { id: sellerDvat.id },
          data: {
            wallet: newWallet.toFixed(2),
            updatedById: currentUserId,
            updatedAt: new Date(),
          },
        });

        // Create wallet_history entry
        await prisma.wallet_history.create({
          data: {
            dvatId: sellerDvat.id,
            refineryId: targetSale.refineryId,
            old_quantity: String(payload.oldQuantityLitres || "0"),
            new_quantity: String(payload.newQuantityLitres || "0"),
            old_amount: String((payload.oldTotalAmount || 0).toFixed(2)),
            new_amount: String((payload.newTotalAmount || 0).toFixed(2)),
            old_wallet: currentWallet.toFixed(2),
            new_wallet: newWallet.toFixed(2),
            difference_amount: payload.vatDifference.toFixed(2),
            invoice_number: payload.invoice_number,
            type: payload.vatDifference >= 0 ? "CREDIT" : "DEBIT",
            status: "ACTIVE",
          },
        });
      }
    }

    return {
      status: true,
      data: null,
      message: "Sale Completed successfully.",
      functionname,
    };
  } catch (error) {
    return {
      status: false,
      data: null,
      message: errorToString(error),
      functionname,
    };
  }
};

export default DispatchRefinerySale;
