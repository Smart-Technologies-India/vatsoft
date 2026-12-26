"use server";

import { errorToString } from "@/utils/methods";
import { ApiResponseType, createResponse } from "@/models/response";
import prisma from "../../../prisma/database";
import { returns_01 } from "@prisma/client";
import { getCurrentUserId, getCurrentDvatId } from "@/lib/auth";
import { customAlphabet } from "nanoid";
import dayjs, { Dayjs } from "dayjs";

interface AddPaymentSubmitPayload {
  id: number;
  rr_number: string;
  penalty: string;
  pending_payment?: string;
  vatamount: string;
  interestamount: string;
  totaltaxamount: string;
  pending_cash?: string;
  tax_credit: string;
  balance_forward: string;
  paid_challans: string;
  shortfall: string;
}

const AddPaymentSubmit = async (
  payload: AddPaymentSubmitPayload,
): Promise<ApiResponseType<returns_01 | null>> => {
  const functionname: string = AddPaymentSubmit.name;
  const nanoid = customAlphabet("1234567890", 12);

  const cpin: string = nanoid();

  try {
    const currentUserId = await getCurrentUserId();
    const currentDvatId = await getCurrentDvatId();
    if (!currentUserId || !currentDvatId) {
      return {
        status: false,
        data: null,
        message: "Not authenticated. Please login.",
        functionname: "AddPaymentSubmit",
      } as any;
    }

    const result: returns_01 = await prisma.$transaction(async (prisma) => {
      const isExist = await prisma.returns_01.findFirst({
        where: {
          id: payload.id,
          deletedAt: null,
          deletedById: null,
          status: "ACTIVE",
          OR: [
            {
              return_type: "REVISED",
            },
            {
              return_type: "ORIGINAL",
            },
          ],
        },
        include: {
          dvat04: true,
        },
      });

      if (!isExist) {
        throw new Error("Invalid Id, try again");
      }

      const updateresponse = await prisma.returns_01.update({
        where: {
          id: payload.id,
          deletedAt: null,
          deletedById: null,
          status: "ACTIVE",
        },
        data: {
          transaction_date: new Date(),
          paymentmode: "ONLINE",
          rr_number: payload.rr_number,
          penalty: payload.penalty,
          filing_datetime: new Date(),
          challan_number: cpin,
          ...(payload.pending_payment && {
            pending_payment: payload.pending_payment,
          }),
          ...(payload.pending_cash && {
            cash_payment: payload.pending_cash,
          }),
          interest: payload.interestamount,
          vatamount: payload.vatamount,
          total_tax_amount: payload.totaltaxamount,
          status: "PAID",
          track_id: "0",
          transaction_id: "0",
          is_quarterly: isExist.dvat04.frequencyFilings == "QUARTERLY",
        },
        include: {
          dvat04: true,
        },
      });

      if (!updateresponse) {
        throw new Error("Something went wrong! Unable to update");
      }

      const taxCreditAmount = parseFloat(payload.tax_credit || "0");
      let currentWalletBalance = parseFloat(
        updateresponse.dvat04.wallet || "0",
      );

      if (taxCreditAmount > 0) {
        //   add the tex credit amount in wallet column
        const newWalletBalance = currentWalletBalance + taxCreditAmount;

        const dvat_response = await prisma.dvat04.update({
          where: {
            id: updateresponse.dvat04Id,
          },
          data: {
            wallet: newWalletBalance.toFixed(2),
          },
        });
        if (!dvat_response) {
          throw new Error("Something went wrong! Unable to update wallet");
        }

        const liquorWalletHistory = await prisma.liquor_wallet_history.create({
          data: {
            sellerId: 1,
            dvatId: updateresponse.dvat04Id,
            type: "CREDIT",
            old_wallet: currentWalletBalance.toFixed(2),
            new_wallet: newWalletBalance.toFixed(2),
            invoice_number: `ITC-${updateresponse.id}-${updateresponse.month}`,
            status: "ACTIVE",
            amount: taxCreditAmount.toFixed(2),
            returns_01_id: updateresponse.id,
          },
        });

        if (!liquorWalletHistory) {
          throw new Error(
            "Something went wrong! Unable to create liquor wallet history",
          );
        }

        currentWalletBalance = newWalletBalance;
      }

      const balance_forward = parseFloat(payload.balance_forward || "0");

      if (balance_forward > 0) {
        const newWallet = currentWalletBalance - balance_forward;

        const dvat_response_penalty = await prisma.dvat04.update({
          where: {
            id: updateresponse.dvat04Id,
          },
          data: {
            wallet: newWallet.toFixed(2),
          },
        });
        if (!dvat_response_penalty) {
          throw new Error("Something went wrong! Unable to update penalty");
        }

        const liquorWalletHistoryPenalty =
          await prisma.liquor_wallet_history.create({
            data: {
              sellerId: 1,
              dvatId: updateresponse.dvat04Id,
              type: "DEBIT",
              old_wallet: currentWalletBalance.toFixed(2),
              new_wallet: newWallet.toFixed(2),
              invoice_number: `PENALTY-${updateresponse.id}-${updateresponse.month}`,
              status: "ACTIVE",
              amount: balance_forward.toFixed(2),
              returns_01_id: updateresponse.id,
            },
          });

        if (!liquorWalletHistoryPenalty) {
          throw new Error(
            "Something went wrong! Unable to create liquor wallet history for penalty",
          );
        }

        currentWalletBalance = newWallet;
      }

      if (
        ["RESTAURANT", "LIQUOR"].includes(
          updateresponse.dvat04.commodity ?? "",
        ) &&
        updateresponse.month == "November" &&
        updateresponse.year == "2026"
      ) {
        const paid_challans = parseFloat(payload.paid_challans ?? "0");

        // Get previous month and year
        const currentMonthIndex = getMonthIndex(updateresponse.month ?? "");
        let previousMonthIndex = currentMonthIndex - 1;
        let previousYear = updateresponse.year;

        if (previousMonthIndex < 0) {
          previousMonthIndex = 11; // December
          previousYear = (parseFloat(updateresponse.year) - 1).toString();
        }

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
        const previousMonth = monthNames[previousMonthIndex];

        // Get last month's return
        const lastMonthReturn = await prisma.returns_01.findFirst({
          where: {
            dvat04Id: updateresponse.dvat04Id,
            month: previousMonth,
            year: previousYear,
            deletedAt: null,
            deletedById: null,
            status: "PAID",
            OR: [
              {
                return_type: "REVISED",
              },
              {
                return_type: "ORIGINAL",
              },
            ],
          },
        });

        const last_month_cash_payment = lastMonthReturn
          ? parseFloat(lastMonthReturn.cash_payment ?? "0")
          : 0;
        const last_month_pending_payment = lastMonthReturn
          ? parseFloat(lastMonthReturn.pending_payment ?? "0")
          : 0;
        const carry_forward =
          last_month_cash_payment + last_month_pending_payment;

        const shortfall =
          parseFloat(payload.shortfall ?? "0") - paid_challans - carry_forward;

        const liquor_wallet_history =
          await prisma.liquor_wallet_history.findMany({
            where: {
              dvatId: updateresponse.dvat04Id,
              returns: `${updateresponse.dvat04Id}-${updateresponse.month}`,
              deletedAt: null,
              type: "DEBIT",
            },
          });
        const wallet_paid_amount = liquor_wallet_history.reduce(
          (total, entry) => total + parseFloat(entry.amount ?? "0"),
          0,
        );

        const final =
          wallet_paid_amount - shortfall - paid_challans - carry_forward;
        // console.log("Wallet paid amount:", wallet_paid_amount);
        // console.log("Shortfall:", shortfall);
        // console.log("Paid challans:", paid_challans);
        // console.log("Carry forward:", carry_forward);
        // console.log("Final amount:", final);

        if (final !== 0) {
          const currentWalletBalance = parseFloat(
            updateresponse.dvat04.wallet ?? "0",
          );
          let newWalletBalance: number;
          let transactionType: "DEBIT" | "CREDIT";

          if (final < 0) {
            if (currentWalletBalance - Math.abs(final) < 0) {
              throw new Error(
                "Wallet balance insufficient for this transaction kindly contact administrator.",
              );
            }
            // Negative: debit from wallet
            transactionType = "DEBIT";
            newWalletBalance = currentWalletBalance - Math.abs(final);
          } else {
            // Positive: credit to wallet
            transactionType = "CREDIT";
            newWalletBalance = currentWalletBalance + final;
          }

          // Update wallet balance
          const dvat_response = await prisma.dvat04.update({
            where: {
              id: updateresponse.dvat04Id,
            },
            data: {
              wallet: newWalletBalance.toFixed(2),
            },
          });
          if (!dvat_response) {
            throw new Error("Something went wrong! Unable to update wallet");
          }

          // Create wallet history entry
          const liquor_wallet_history =
            await prisma.liquor_wallet_history.create({
              data: {
                dvatId: updateresponse.dvat04Id,
                amount: Math.abs(final).toFixed(2),
                type: transactionType,
                sellerId: 1,
                status: "ACTIVE",
                old_wallet: currentWalletBalance.toFixed(2),
                new_wallet: newWalletBalance.toFixed(2),
                invoice_number: `RETURN-${updateresponse.id}-${updateresponse.month}`,
                returns_01_id: updateresponse.id,
              },
            });

          if (!liquor_wallet_history) {
            throw new Error(
              "Something went wrong! Unable to create liquor wallet history",
            );
          }

          const return_history = await prisma.returns_entry_history.create({
            data: {
              returnId: updateresponse.id,
              liquor_wallet_historyId: liquor_wallet_history.id,
              amount: Math.abs(final).toFixed(2),
              old_amount: currentWalletBalance.toFixed(2),
              new_amount: newWalletBalance.toFixed(2),
              pending_payment: payload.pending_payment ?? "0",
              cash_payment: payload.pending_cash ?? "0",
            },
          });

          if (!return_history) {
            throw new Error(
              "Something went wrong! Unable to create returns entry history",
            );
          }
        }
      }

      const isQuarterlyFiling =
        updateresponse.dvat04.frequencyFilings == "QUARTERLY";

      // await updateReturns01Work(isQuarterlyFiling, updateresponse);

      const filingDate = new Date();

      if (updateresponse.dvat04.compositionScheme || isQuarterlyFiling) {
        const monthsToUpdate = getMonthGroup(updateresponse.month ?? "");

        // Upsert for each month - create if not found, update if found
        for (const month of monthsToUpdate) {
          const dueDate = isQuarterlyFiling
            ? GetCompDueDate(updateresponse.year, month).toDate()
            : dayjs(`${updateresponse.year}-${getMonthIndex(month) + 1}-01`)
                .add(1, "month")
                .date(28)
                .toDate();

          const returnStatus = dueDate >= filingDate ? "FILED" : "LATEFILED";

          await prisma.return_filing.upsert({
            where: {
              dvatid_year_month: {
                dvatid: updateresponse.dvat04Id,
                year: updateresponse.year,
                month: month,
              },
            },
            update: {
              filing_date: filingDate,
              filing_status: true,
              return_status: returnStatus,
            },
            create: {
              dvatid: updateresponse.dvat04Id,
              year: updateresponse.year,
              month: month,
              filing_date: filingDate,
              filing_status: true,
              return_status: returnStatus,
              status: "ACTIVE",
              createdById: currentUserId,
              due_date: dueDate.toISOString(),
            },
          });
        }
      } else {
        // Upsert for single month - create if not found, update if found
        const month = updateresponse.month ?? "";
        const dueDate = dayjs(
          `${updateresponse.year}-${getMonthIndex(month) + 1}-01`,
        )
          .add(1, "month")
          .date(28)
          .toDate();

        const returnStatus = dueDate >= filingDate ? "FILED" : "LATEFILED";

        await prisma.return_filing.upsert({
          where: {
            dvatid_year_month: {
              dvatid: updateresponse.dvat04Id,
              year: updateresponse.year,
              month: month,
            },
          },
          update: {
            filing_date: filingDate,
            filing_status: true,
            return_status: returnStatus,
          },
          create: {
            dvatid: updateresponse.dvat04Id,
            year: updateresponse.year,
            month: month,
            filing_date: filingDate,
            filing_status: true,
            return_status: returnStatus,
            status: "ACTIVE",
            createdById: currentUserId,
            due_date: dueDate.toISOString(),
          },
        });
      }

      return updateresponse;
    });

    return createResponse({
      message: "Payment completed successfully.",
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

export default AddPaymentSubmit;

const getMonthGroup = (currentMonth: string): string[] => {
  const monthGroups = [
    ["April", "May", "June"],
    ["July", "August", "September"],
    ["October", "November", "December"],
    ["January", "February", "March"],
  ];

  // Find the group that contains the current month
  for (const group of monthGroups) {
    if (group.includes(currentMonth)) {
      return group;
    }
  }

  return [];
};

const getMonthIndex = (monthName: string): number => {
  const months = [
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
  return months.indexOf(monthName);
};
const GetCompDueDate = (year: string, month: string): Dayjs => {
  let nextMonth: number;

  // Determine the next month based on the input month
  if (["April", "May", "June"].includes(month)) {
    nextMonth = 6; // July
  } else if (["July", "August", "September"].includes(month)) {
    nextMonth = 9; // October
  } else if (["October", "November", "December"].includes(month)) {
    nextMonth = 0; // January of next year
  } else if (["January", "February", "March"].includes(month)) {
    nextMonth = 3; // April
  } else {
    nextMonth = new Date(parseInt(year), 0).getMonth(); // Default case (though this shouldn't occur)
  }

  // Create the due date using Day.js and convert it to a Date object
  return dayjs(
    `${parseInt(year) + (nextMonth === 0 ? 1 : 0)}-${nextMonth + 1}-29`,
  );
};
