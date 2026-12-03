"use server";

import { getCurrentDvatId, getCurrentUserId } from "@/lib/auth";
import { ApiResponseType, createResponse } from "@/models/response";
import prisma from "../../../prisma/database";
import { customAlphabet } from "nanoid";
import { errorToString } from "@/utils/methods";
import { Quarter } from "@prisma/client";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

interface AddLiquorWalletTransactionPayload {
  amount: number;
  remark?: string;
  year?: string;
  month?: string;
}

interface AddLiquorWalletTransactionResult {
  challanId: number;
  amount: string;
  returnMonth: string;
  returnYear: string;
  returnMonthNumber: number;
}

const AddLiquorWalletTransaction = async (
  payload: AddLiquorWalletTransactionPayload,
): Promise<ApiResponseType<AddLiquorWalletTransactionResult | null>> => {
  const functionname = AddLiquorWalletTransaction.name;
  const cpinGenerator = customAlphabet("1234567890", 12);

  try {
    const currentUserId = await getCurrentUserId();
    const currentDvatId = await getCurrentDvatId();

    if (!currentUserId || !currentDvatId) {
      return {
        status: false,
        data: null,
        message: "Not authenticated. Please login.",
        functionname,
      } as any;
    }

    const currentDvat = await prisma.dvat04.findFirst({
      where: {
        id: currentDvatId,
        deletedAt: null,
        deletedById: null,
        status: "APPROVED",
      },
      select: {
        id: true,
        wallet: true,
      },
    });

    if (!currentDvat) {
      return createResponse({
        message: "Current DVAT profile not found.",
        functionname,
      });
    }

    if (payload.amount <= 0) {
      return createResponse({
        message: "Amount must be greater than 0.",
        functionname,
      });
    }

    const amountStr = payload.amount.toFixed(2);
    const challanRemark = `LIQUOR_WALLET_TOPUP#AMOUNT:${amountStr}#DATE:${new Date().toISOString().split("T")[0]}${payload.remark ? `#REMARK:${payload.remark}` : ""}`;

    // Determine which month the challan should be assigned to
    let challanMonthInfo;
    
    if (payload.month && payload.year) {
      // User selected a specific month from dropdown
      const monthNumber = MONTH_NAMES.indexOf(payload.month) + 1;
      challanMonthInfo = {
        month: payload.month,
        year: payload.year,
        monthNumber: monthNumber,
      };
    } else {
      const currentDate = new Date();
      const currentDayOfMonth = currentDate.getDate();
      const currentMonth = currentDate.getMonth(); // 0-11
      const currentYear = String(currentDate.getFullYear());

      // Get previous month
      const previousMonthIndex = currentMonth === 0 ? 11 : currentMonth - 1;
      const previousMonthName = MONTH_NAMES[previousMonthIndex];
      const previousMonthYear = currentMonth === 0 ? String(Number(currentYear) - 1) : currentYear;

      // Check previous month return filing status
      const previousMonthReturn = await prisma.returns_01.findFirst({
        where: {
          dvat04Id: currentDvatId,
          month: previousMonthName,
          year: previousMonthYear,
          deletedAt: null,
          deletedById: null,
        },
        select: {
          status: true,
        },
      });

      // If previous month return is PAID, use current month
      if (previousMonthReturn && previousMonthReturn.status === "PAID") {
        const currentMonthName = MONTH_NAMES[currentMonth];
        challanMonthInfo = {
          month: currentMonthName,
          year: currentYear,
          monthNumber: currentMonth + 1,
        };
      } 
      // Previous month return is either not PAID or doesn't exist
      // If current date is 15 or later, assign to current month (15+ days grace period)
      else if (currentDayOfMonth >= 15) {
        const currentMonthName = MONTH_NAMES[currentMonth];
        challanMonthInfo = {
          month: currentMonthName,
          year: currentYear,
          monthNumber: currentMonth + 1,
        };
      } 
      // If current date is before 15th, assign to previous month (extra time to settle)
      else {
        challanMonthInfo = {
          month: previousMonthName,
          year: previousMonthYear,
          monthNumber: previousMonthIndex + 1,
        };
      }
    }

    // Check if a return already exists for the determined month/year
    let existingReturn = await prisma.returns_01.findFirst({
      where: {
        dvat04Id: currentDvatId,
        year: challanMonthInfo.year,
        month: challanMonthInfo.month,
        deletedAt: null,
        deletedById: null,
      },
      select: {
        id: true,
      },
    });

    let returnId: number;

    const quarters: Record<string, Quarter> = {
      April: Quarter.QUARTER1,
      May: Quarter.QUARTER1,
      June: Quarter.QUARTER1,
      July: Quarter.QUARTER2,
      August: Quarter.QUARTER2,
      September: Quarter.QUARTER2,
      October: Quarter.QUARTER3,
      November: Quarter.QUARTER3,
      December: Quarter.QUARTER3,
      January: Quarter.QUARTER4,
      February: Quarter.QUARTER4,
      March: Quarter.QUARTER4,
    };

    // If return doesn't exist, create a new one
    if (!existingReturn) {
      const returnRemark = `AUTO_LIQUOR_WALLET_TOPUP#${challanMonthInfo.year}#${challanMonthInfo.monthNumber}`;
      const newReturn = await prisma.returns_01.create({
        data: {
          rr_number: ``,
          return_type: "ORIGINAL",
          year: challanMonthInfo.year,
          month: challanMonthInfo.month,
          quarter: quarters[challanMonthInfo.month],
          dvat04Id: currentDvatId,
          file_status: "ACTIVE",
          remarks: returnRemark,
          status: "ACTIVE",
          createdById: currentUserId,
          updatedById: currentUserId,
          filing_datetime: new Date(),
        },
      });
      returnId = newReturn.id;
    } else {
      returnId = existingReturn.id;
    }

    // Create challan
    const expireDate = new Date();
    expireDate.setDate(expireDate.getDate() + 7);

    const created = await prisma.challan.create({
      data: {
        dvatid: currentDvatId,
        returnid: returnId,
        cpin: cpinGenerator(),
        vat: amountStr,
        interest: "0",
        penalty: "0",
        latefees: "0",
        others: "0",
        total_tax_amount: amountStr,
        reason: "OTHERS",
        remark: challanRemark,
        paymentmode: "ONLINE",
        paymentstatus: "CREATED",
        expire_date: expireDate,
        createdById: currentUserId,
        updatedById: currentUserId,
        transaction_date: new Date(),
      },
    });

    return createResponse({
      message: "Liquor wallet top-up challan created successfully.",
      functionname,
      data: {
        challanId: created.id,
        amount: amountStr,
        returnMonth: challanMonthInfo.month,
        returnYear: challanMonthInfo.year,
        returnMonthNumber: challanMonthInfo.monthNumber,
      },
    });
  } catch (error) {
    return createResponse({
      message: errorToString(error),
      functionname,
    });
  }
};

export default AddLiquorWalletTransaction;
