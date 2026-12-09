"use server";
interface ConvertDvat30APayload {
  dvatid: number;
  startDate?: string;
  endDate?: string;
  sessionId?: string;
}

import { errorToString } from "@/utils/methods";
import { ApiResponseType, createResponse } from "@/models/response";
import {
  CategoryOfEntry,
  commodity_master,
  daily_purchase,
  DvatType,
  InputTaxCredit,
  NaturePurchase,
  NaturePurchaseOption,
  PurchaseType,
  Quarter,
  returns_01,
  ReturnType,
  Status,
  tin_number_master,
} from "@prisma/client";
import { getCurrentUserId, getCurrentDvatId } from "@/lib/auth";
import prisma from "../../../prisma/database";
import { customAlphabet } from "nanoid";
import { updateProgress, autoCleanupProgress } from "@/lib/progressSocket";

const ConvertDvat30A = async (
  payload: ConvertDvat30APayload,
): Promise<ApiResponseType<returns_01 | null>> => {
  const functionname: string = ConvertDvat30A.name;
  const chunkSize = 100;

  const monthNames = [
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

  try {
    const currentUserId = await getCurrentUserId();
    const currentDvatId = await getCurrentDvatId();
    if (!currentUserId || !currentDvatId) {
      return {
        status: false,
        data: null,
        message: "Not authenticated. Please login.",
        functionname: "ConvertDvat30A",
      } as any;
    }

    let returnInvoiceResult: returns_01 | null = null;

    const april2026 = new Date(2026, 3, 1);
    const startOfMonth = (date: Date) =>
      new Date(date.getFullYear(), date.getMonth(), 1);
    const addMonths = (date: Date, months: number) =>
      new Date(date.getFullYear(), date.getMonth() + months, 1);

    const dvat04 = await prisma.dvat04.findFirst({
      where: { id: payload.dvatid, deletedAt: null, deletedById: null },
    });

    if (!dvat04) {
      throw new Error("User Dvat04 not found.");
    }

    const shouldUseSelectedPeriod = Boolean(
      payload.startDate || payload.endDate,
    );

    const invoiceDateFilter: {
      gte?: Date;
      lte?: Date;
    } = {};

    if (payload.startDate) {
      invoiceDateFilter.gte = new Date(payload.startDate);
    }

    if (payload.endDate) {
      let endDate = new Date(payload.endDate);
      // If endDate is the 1st of a month, it means "up to end of previous month"
      // So set it to the last day of the previous month
      if (endDate.getDate() === 1) {
        endDate = new Date(endDate.getFullYear(), endDate.getMonth(), 0);
      }
      endDate.setHours(23, 59, 59, 999);
      invoiceDateFilter.lte = endDate;
    }

    const candidateRows = await prisma.daily_purchase.findMany({
      where: {
        deletedAt: null,
        deletedById: null,
        status: "ACTIVE",
        dvat04Id: payload.dvatid,
        is_dvat_30a: false,
        ...(Object.keys(invoiceDateFilter).length > 0 && {
          invoice_date: invoiceDateFilter,
        }),
      },
      include: {
        dvat04: true,
        commodity_master: true,
        seller_tin_number: true,
      },
    });

    if (candidateRows.length === 0) {
      throw new Error("There is no remaning daily purchase");
    }

    const lowestInvoiceDate = candidateRows.reduce((minDate, row) => {
      const rowDate = new Date(row.invoice_date);
      return rowDate < minDate ? rowDate : minDate;
    }, new Date(candidateRows[0].invoice_date));

    const targetStartDate =
      startOfMonth(lowestInvoiceDate).getTime() < april2026.getTime()
        ? april2026
        : startOfMonth(lowestInvoiceDate);

    const targetEndDate = addMonths(targetStartDate, 1);

    const data_to_create = shouldUseSelectedPeriod
      ? candidateRows
      : candidateRows.filter((row) => {
          const invoiceDate = new Date(row.invoice_date);
          if (targetStartDate.getTime() === april2026.getTime()) {
            return invoiceDate < targetEndDate;
          }

          return invoiceDate >= targetStartDate && invoiceDate < targetEndDate;
        });

    if (data_to_create.length === 0) {
      throw new Error("No purchase rows found for selected period.");
    }

    let cursorDate = targetStartDate;
    let returnInvoice: returns_01 | null = null;

    for (let monthAttempts = 0; monthAttempts < 24; monthAttempts += 1) {
      const monthStartDate = startOfMonth(cursorDate);
      const monthEndDate = addMonths(monthStartDate, 1);

      const monthName = monthNames[monthStartDate.getMonth()];
      const monthYear = monthStartDate.getFullYear().toString();

      const monthReturns = await prisma.returns_01.findMany({
        where: {
          year: monthYear,
          month: monthName,
          dvat04Id: payload.dvatid,
          OR: [{ return_type: "REVISED" }, { return_type: "ORIGINAL" }],
          deletedAt: null,
          deletedById: null,
        },
        orderBy: {
          id: "asc",
        },
      });

      const isUnpaid = (rrNumber?: string | null) =>
        rrNumber == null || rrNumber.trim() === "";

      const hasPaidReturnInMonth = monthReturns.some(
        (entry) => !isUnpaid(entry.rr_number),
      );

      if (hasPaidReturnInMonth) {
        cursorDate = monthEndDate;
        continue;
      }

      const unpaidReturn =
        monthReturns.find(
          (entry) =>
            entry.return_type === "REVISED" && isUnpaid(entry.rr_number),
        ) ||
        monthReturns.find(
          (entry) =>
            entry.return_type === "ORIGINAL" && isUnpaid(entry.rr_number),
        );

      if (unpaidReturn) {
        returnInvoice = unpaidReturn;
        break;
      }

      returnInvoice = await prisma.returns_01.create({
        data: {
          rr_number: "",
          return_type: ReturnType.ORIGINAL,
          year: monthYear,
          month: monthName,
          quarter: getQuarter(monthName) as Quarter,
          dvat04Id: dvat04.id,
          filing_datetime: new Date(),
          file_status: Status.ACTIVE,
          total_tax_amount: "0",
          status: Status.ACTIVE,
          compositionScheme: dvat04.compositionScheme,
          createdById: currentUserId,
        },
      });
      break;
    }

    if (!returnInvoice) {
      throw new Error("No eligible unpaid return found.");
    }

    // For quarterly filing, delete NIL entries from all 3 months' returns
    // For normal filing, delete NIL entries from the single return
    if (dvat04.frequencyFilings === "QUARTERLY") {
      const quarterForMonth = getQuarter(returnInvoice.month || "");
      const quarterMonthsMap: Record<string, string[]> = {
        QUARTER1: ["April", "May", "June"],
        QUARTER2: ["July", "August", "September"],
        QUARTER3: ["October", "November", "December"],
        QUARTER4: ["January", "February", "March"],
      };

      const quarterMonths = quarterMonthsMap[quarterForMonth] || [];

      // Find all returns for all 3 months in this quarter
      const allQuarterlyReturns = await prisma.returns_01.findMany({
        where: {
          year: returnInvoice.year,
          month: { in: quarterMonths },
          dvat04Id: payload.dvatid,
          deletedAt: null,
          deletedById: null,
        },
      });

      // Delete NIL entries for all quarterly returns
      if (allQuarterlyReturns.length > 0) {
        await prisma.returns_entry.updateMany({
          where: {
            returns_01Id: { in: allQuarterlyReturns.map((r) => r.id) },
            isnil: true,
            deletedAt: null,
            OR: [
              {
                dvat_type: "DVAT_30",
              },
              {
                dvat_type: "DVAT_30_A",
              },
            ],
          },
          data: {
            updatedById: currentUserId,
            deletedById: currentUserId,
            deletedAt: new Date(),
            status: "INACTIVE",
          },
        });
      }
    } else {
      // For normal monthly filing, delete NIL entries only for this return
      const nilEntries = await prisma.returns_entry.findMany({
        where: {
          returns_01Id: returnInvoice.id,
          isnil: true,
          deletedAt: null,
        },
      });

      if (nilEntries.length > 0) {
        await prisma.returns_entry.updateMany({
          where: {
            returns_01Id: returnInvoice.id,
            isnil: true,
            deletedAt: null,
            OR: [
              {
                dvat_type: "DVAT_30",
              },
              {
                dvat_type: "DVAT_30_A",
              },
            ],
          },
          data: {
            updatedById: currentUserId,
            deletedById: currentUserId,
            deletedAt: new Date(),
            status: "INACTIVE",
          },
        });
      }
    }

    const nanoid = customAlphabet("1234567890abcdefghijklmnopqrstunvxyz", 12);
    const totalRows = data_to_create.length;
    const totalChunks = Math.ceil(totalRows / chunkSize);

    // Send initial progress update
    if (payload.sessionId) {
      updateProgress(payload.sessionId, {
        total: totalRows,
        processed: 0,
        percent: 0,
        statusText: `Initializing processing for ${totalRows} rows in ${totalChunks} batches...`,
      });
    }

    for (let start = 0; start < totalRows; start += chunkSize) {
      const chunkRows = data_to_create.slice(start, start + chunkSize);
      const chunkIndex = Math.floor(start / chunkSize) + 1;

      await prisma.$transaction(async (tx) => {
        if (!candidateRows[0].dvat04.compositionScheme) {
          const urnNumbers = chunkRows
            .map((val) => val.urn_number)
            .filter((urn): urn is string => urn !== null);

          // find if return entry urn_number already exists in the database
          const existingUrnNumbers = await tx.returns_entry.findMany({
            where: {
              urn_number: { in: urnNumbers },
              deletedAt: null,
              deletedById: null,
              returns_01Id: returnInvoice.id,
              dvat_type: DvatType.DVAT_30,
            },
            select: {
              urn_number: true,
            },
          });

          const existingUrnSet = new Set(
            existingUrnNumbers.map((e) => e.urn_number),
          );

          // Create return entries only for rows with new URN numbers
          const newReturnEntries = chunkRows
            .filter((row) => !existingUrnSet.has(row.urn_number || ""))
            .map(
              (
                val: daily_purchase & {
                  seller_tin_number: tin_number_master;
                  commodity_master: commodity_master;
                },
              ) => ({
                returns_01Id: returnInvoice.id,
                dvat_type: val.is_local ? DvatType.DVAT_30 : DvatType.DVAT_30_A,
                status: Status.ACTIVE,
                createdById: currentUserId,
                urn_number: val.urn_number || nanoid(),
                invoice_date: val.invoice_date,
                invoice_number: val.invoice_number,
                seller_tin_numberId: val.seller_tin_numberId,
                category_of_entry: CategoryOfEntry.INVOICE,
                total_invoice_number: (
                  parseFloat(val.amount) + parseFloat(val.vatamount)
                ).toFixed(2),
                commodity_masterId: val.commodity_masterId,
                ...(val.is_local && {
                  purchase_type: PurchaseType.TAXABLE_RATE,
                }),
                ...(!val.is_local &&
                  val.is_against_cform && {
                    purchase_type: PurchaseType.FORMC_CONCESSION,
                  }),
                ...(!val.is_local &&
                  val.is_against_fform && {
                    purchase_type: PurchaseType.STOCK_TRANSFER,
                  }),
                ...(!val.is_local &&
                  val.is_export && {
                    purchase_type: PurchaseType.OUTSIDE_INDIA,
                  }),
                ...(!val.is_local &&
                  !val.is_against_cform &&
                  !val.is_against_fform &&
                  !val.is_export && {
                    purchase_type: PurchaseType.TAXABLE_RATE,
                  }),
                nature_purchase: NaturePurchase.OTHER_GOODS,
                nature_purchase_option: NaturePurchaseOption.REGISTER_DEALERS,
                input_tax_credit: InputTaxCredit.ITC_ELIGIBLE,
                place_of_supply: parseInt(
                  val.seller_tin_number.tin_number.substring(0, 2),
                ),
                tax_percent: val.tax_percent,
                amount: val.amount,
                vatamount: val.vatamount,
                remarks: "",
                quantity: val.quantity,
                description_of_goods: val.commodity_master.product_name,
              }),
            );

          if (newReturnEntries.length > 0) {
            await tx.returns_entry.createMany({
              data: newReturnEntries,
            });
          }
        }

        const updateResponse = await tx.daily_purchase.updateMany({
          where: {
            deletedAt: null,
            deletedBy: null,
            status: "ACTIVE",
            dvat04Id: payload.dvatid,
            is_dvat_30a: false,
            id: {
              in: chunkRows.map((item) => item.id),
            },
          },
          data: {
            is_dvat_30a: true,
            updatedById: currentUserId,
          },
        });

        if (updateResponse.count !== chunkRows.length) {
          throw new Error("Unable to update one or more purchase rows.");
        }
      });

      // Emit progress update
      if (payload.sessionId) {
        const processed = Math.min(start + chunkSize, totalRows);
        const percent = Math.round((processed / totalRows) * 100);
        updateProgress(payload.sessionId, {
          total: totalRows,
          processed,
          percent,
          statusText: `Processing batch ${chunkIndex} of ${totalChunks}...`,
        });
      }
    }

    returnInvoiceResult = returnInvoice;

    // Schedule progress cleanup
    if (payload.sessionId) {
      autoCleanupProgress(payload.sessionId);
    }

    return createResponse({
      message: `Convert to DVAT 30/30 A Completed. Processed ${totalRows} purchase row(s) in ${totalChunks} batch(es) of ${chunkSize}.`,
      functionname,
      data: returnInvoiceResult,
    });
  } catch (e) {
    return createResponse({
      message: errorToString(e),
      functionname,
    });
  }
};

export default ConvertDvat30A;

const getQuarter = (month: string): string => {
  // Define the mapping of months to quarters
  const quarterMap: {
    [key: string]: "QUARTER1" | "QUARTER2" | "QUARTER3" | "QUARTER4";
  } = {
    April: "QUARTER1",
    May: "QUARTER1",
    June: "QUARTER1",
    July: "QUARTER2",
    August: "QUARTER2",
    September: "QUARTER2",
    October: "QUARTER3",
    November: "QUARTER3",
    December: "QUARTER3",
    January: "QUARTER4",
    February: "QUARTER4",
    March: "QUARTER4",
  };

  // Return the corresponding quarter for the given month
  return quarterMap[month] || "QUARTER1";
};
