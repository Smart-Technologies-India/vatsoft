"use server";

import { getCurrentDvatId } from "@/lib/auth";
import { ApiResponseType, createResponse } from "@/models/response";
import { errorToString } from "@/utils/methods";
import prisma from "../../../prisma/database";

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

interface MonthOption {
  month: string;
  year: string;
  monthNumber: number;
  status: string;
}

interface GetChallanMonthInfoResult {
  month: string;
  year: string;
  monthNumber: number;
  hasMultipleOptions: boolean;
  availableMonths: MonthOption[];
}

const GetChallanMonthInfo = async (): Promise<
  ApiResponseType<GetChallanMonthInfoResult | null>
> => {
  const functionname = GetChallanMonthInfo.name;

  try {
    const currentDvatId = await getCurrentDvatId();

    if (!currentDvatId) {
      return {
        status: false,
        data: null,
        message: "Not authenticated. Please login.",
        functionname,
      } as any;
    }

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

    // If previous month return is PAID, use current month only
    if (previousMonthReturn && previousMonthReturn.status === "PAID") {
      const currentMonthName = MONTH_NAMES[currentMonth];
      return createResponse({
        message: "Challan month information retrieved successfully.",
        functionname,
        data: {
          month: currentMonthName,
          year: currentYear,
          monthNumber: currentMonth + 1,
          hasMultipleOptions: false,
          availableMonths: [],
        },
      });
    }

    // Previous month return is not PAID or doesn't exist
    // If current date is before 15th, assign to previous month only
    if (currentDayOfMonth < 15) {
      return createResponse({
        message: "Challan month information retrieved successfully.",
        functionname,
        data: {
          month: previousMonthName,
          year: previousMonthYear,
          monthNumber: previousMonthIndex + 1,
          hasMultipleOptions: false,
          availableMonths: [],
        },
      });
    }

    // Current date is 15 or later AND previous month is pending
    // User can select from current month and previous month only (previous month is the cutoff)
    const currentMonthName = MONTH_NAMES[currentMonth];
    const availableMonths: MonthOption[] = [];

    // Add current month
    availableMonths.push({
      month: currentMonthName,
      year: currentYear,
      monthNumber: currentMonth + 1,
      status: "CURRENT",
    });

    // Add previous month (November is the cutoff - don't go back further)
    availableMonths.push({
      month: previousMonthName,
      year: previousMonthYear,
      monthNumber: previousMonthIndex + 1,
      status: previousMonthReturn?.status || "PENDING",
    });

    // Default to current month if no other options
    const defaultMonth = availableMonths[0];

    return createResponse({
      message: "Challan month information retrieved successfully.",
      functionname,
      data: {
        month: defaultMonth.month,
        year: defaultMonth.year,
        monthNumber: defaultMonth.monthNumber,
        hasMultipleOptions: availableMonths.length > 1,
        availableMonths,
      },
    });
  } catch (error) {
    return createResponse({
      message: errorToString(error),
      functionname,
    });
  }
};

export default GetChallanMonthInfo;
