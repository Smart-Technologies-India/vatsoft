"use server";
import { getCurrentUserId, getCurrentDvatId } from "@/lib/auth";
interface CreateDailyPurchasePayload {
  dvatid: number;
  commodityid: number;
  quantity: number;
  seller_tin_id: number;
  invoice_number: string;
  invoice_date: Date;
  tax_percent: string;
  amount: string;
  vatamount: string;
  amount_unit: string;
  against_cfrom: boolean;
  is_against_fform?: boolean;
  is_against_hform?: boolean;
  is_against_iform?: boolean;
  is_against_e1form?: boolean;
  is_export?: boolean;
  is_accept?: boolean;
  payment_status?: PURCHASE_STATUS;
}

import { errorToString, getOrCreateReturns01 } from "@/utils/methods";
import { ApiResponseType, createResponse } from "@/models/response";
import { PURCHASE_STATUS, stock } from "@prisma/client";
import prisma from "../../../prisma/database";
import { customAlphabet } from "nanoid";

const CreateDailyPurchase = async (
  payload: CreateDailyPurchasePayload,
): Promise<ApiResponseType<stock | null>> => {
  const functionname: string = CreateDailyPurchase.name;

  try {
    const currentUserId = await getCurrentUserId();
    const currentDvatId = await getCurrentDvatId();
    if (!currentUserId || !currentDvatId) {
      return {
        status: false,
        data: null,
        message: "Not authenticated. Please login.",
        functionname: "CreateDailyPurchase",
      } as any;
    }

    const nanoid = customAlphabet("1234567890abcdefghijklmnopqrstuvwyz", 12);
    const ref_no: string = nanoid();
    const result = await prisma.$transaction(async (prisma) => {
      const isdata = await prisma.daily_purchase.findFirst({
        where: {
          deletedAt: null,
          deletedById: null,
          status: "ACTIVE",
          is_dvat_30a: false,
          dvat04Id: payload.dvatid,
        },
        include: {
          dvat04: true,
        },
      });

      const seller_tin_number = await prisma.tin_number_master.findFirst({
        where: {
          id: payload.seller_tin_id,
          deletedAt: null,
        },
      });

      if (!seller_tin_number) {
        throw new Error("Seller TIN number not found.");
      }
      const purchase_is_local =
        seller_tin_number.tin_number.startsWith("25") ||
        seller_tin_number.tin_number.startsWith("26");

      // Get or create returns_01 for this invoice date
      const returns01Id = await getOrCreateReturns01(
        payload.invoice_date,
        currentDvatId,
        currentUserId,
        prisma,
      );

      const commodity_master = await prisma.daily_purchase.create({
        data: {
          dvat04Id: payload.dvatid,
          seller_tin_numberId: payload.seller_tin_id,
          invoice_number: payload.invoice_number,
          invoice_date: payload.invoice_date,
          commodity_masterId: payload.commodityid,
          quantity: payload.quantity,
          tax_percent: payload.tax_percent,
          amount: payload.amount,
          amount_unit: payload.amount_unit,
          vatamount: payload.vatamount,
          is_dvat_30a: false,
          createdById: currentUserId,
          is_local: purchase_is_local,
          is_against_cform: payload.against_cfrom,
          is_against_fform: payload.is_against_fform ?? false,
          is_against_hform: payload.is_against_hform ?? false,
          is_against_iform: payload.is_against_iform ?? false,
          is_against_e1form: payload.is_against_e1form ?? false,
          is_export: payload.is_export ?? false,
          is_accept: payload.is_accept ?? false,
          urn_number: ref_no,
          payment_status: !purchase_is_local
            ? "PAID"
            : (payload.payment_status ?? PURCHASE_STATUS.DUE),
          returns_01_id: returns01Id,
        },
        include: {
          seller_tin_number: true,
        },
      });

      if (!commodity_master) {
        throw new Error(
          "Something went wrong. Unable to create daily purchase.",
        );
      }

      if (
        isdata &&
        commodity_master.seller_tin_number.tin_number == isdata.dvat04.tinNumber
      ) {
        throw new Error("Invalid TIN number.");
      }

      const isstock = await prisma.stock.findFirst({
        where: {
          deletedAt: null,
          deletedById: null,
          status: "ACTIVE",
          dvat04Id: payload.dvatid,
          commodity_masterId: payload.commodityid,
        },
      });

      if (isstock) {
        const stock_respone = await prisma.stock.update({
          where: {
            id: isstock.id,
            deletedAt: null,
            deletedById: null,
          },
          data: {
            quantity: payload.quantity + isstock.quantity,
            updatedById: currentUserId,
          },
        });
        if (!stock_respone) {
          throw new Error("Unable to update stock.");
        }
        return stock_respone;
      } else {
        const stock_respone = await prisma.stock.create({
          data: {
            quantity: payload.quantity,
            commodity_masterId: payload.commodityid,
            dvat04Id: payload.dvatid,
            createdById: currentUserId,
            status: "ACTIVE",
          },
        });

        if (!stock_respone) {
          throw new Error("Unable to create new stock.");
        }
        return stock_respone;
      }
    });

    return createResponse({
      message: "Daily Purchase Created successfully",
      functionname,
      data: result,
    });
  } catch (e) {
    return createResponse({
      message: errorToString(e),
      functionname,
    });
  }
};

export default CreateDailyPurchase;
