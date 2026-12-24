"use server";

import prisma from "@/../prisma/database";
import { getCurrentDvatId } from "@/lib/auth";

export interface PayByWalletLiquorResponse {
  status: boolean;
  message: string;
  data?: {
    old_wallet: string;
    new_wallet: string;
    wallet_deduction: string;
  };
}

export const PayByWalletLiquor = async (input: {
  totalAmount: string;
  invoiceNo: string;
  invoiceDate: Date;
  sellerId: number;
  isAddItem?: boolean;
}): Promise<PayByWalletLiquorResponse> => {
  try {
    const dvatId = await getCurrentDvatId();

    if (!dvatId) {
      return { status: false, message: "DVAT ID not found" };
    }

    // Fetch DVAT04 wallet data
    const dvat04 = await prisma.dvat04.findUnique({
      where: { id: dvatId, deletedAt: null },
    });

    if (!dvat04) {
      return { status: false, message: "DVAT04 record not found" };
    }

    const oldWallet = parseFloat(dvat04.wallet || "0");
    const totalVat = parseFloat(input.totalAmount);

    // Check if wallet has enough balance
    if (oldWallet < totalVat - 0.01) {
      return {
        status: false,
        message: `Insufficient wallet balance. Available: ₹${oldWallet.toFixed(2)}, Required: ₹${totalVat.toFixed(2)}`,
      };
    }

    // Calculate wallet deduction
    const walletDeduction = Math.min(oldWallet, totalVat);
    const newWallet = oldWallet - walletDeduction;

    const invoiceNumberForHistory = input.isAddItem
      ? `${input.invoiceNo}-ADD`
      : input.invoiceNo;

    // Check if liquor_wallet_history already exists
    const existingWalletHistory = await prisma.liquor_wallet_history.findFirst({
      where: {
        dvatId: dvatId,
        sellerId: input.sellerId,
        invoice_number: invoiceNumberForHistory,
        status: "ACTIVE",
        deletedAt: null,
      },
    });

    // If data already exists and isAddItem is false, return early without creating/updating
    if (existingWalletHistory && !input.isAddItem) {
      return {
        status: false,
        message: "Payment record already exists. No changes made.",
        data: {
          old_wallet: oldWallet.toFixed(2),
          new_wallet: oldWallet.toFixed(2),
          wallet_deduction: "0.00",
        },
      };
    }

    // If data already exists and isAddItem is true, proceed with update
    // If data doesn't exist, proceed with creation

    // Update DVAT04 wallet
    await prisma.dvat04.update({
      where: { id: dvatId, deletedAt: null },
      data: {
        wallet: newWallet.toFixed(2),
      },
    });

    // Create or skip wallet history entry based on existing data
    if (!existingWalletHistory) {
      const month = new Date(input.invoiceDate).toLocaleString("default", {
        month: "long",
      });
      await prisma.liquor_wallet_history.create({
        data: {
          dvatId: dvatId,
          sellerId: input.sellerId,
          type: "DEBIT",
          old_wallet: oldWallet.toFixed(2),
          new_wallet: newWallet.toFixed(2),
          invoice_number: invoiceNumberForHistory,
          status: "ACTIVE",
          amount: walletDeduction.toFixed(2),
          returns: `${dvatId}-${month}`,
        },
      });
    }

    await prisma.daily_sale.updateMany({
      where: {
        dvat04Id: dvatId,
        invoice_number: input.invoiceNo,
        seller_tin_numberId: input.sellerId,
        deletedAt: null,
        deletedBy: null,
      },
      data: {
        is_paid: true,
      },
    });

    const urn_respone = await prisma.daily_sale.findMany({
      where: {
        dvat04Id: dvatId,
        invoice_number: input.invoiceNo,
        seller_tin_numberId: input.sellerId,
        deletedAt: null,
        deletedBy: null,
      },
      select: {
        urn_number: true,
      },
    });

    const sellerdata = await prisma.tin_number_master.findUnique({
      where: { id: input.sellerId },
    });

    const is_paid = dvat04.commodity !== "WHOLESALER";

    // Update transport_permit table for wallet payment
    await prisma.transport_permit.create({
      data: {
        invoiceNumber: input.invoiceNo,
        invoiceDate: input.invoiceDate,
        sellerDvatTinNumber: dvat04.tinNumber ?? "",
        sellerDvatTradeName: dvat04.tradename ?? "",
        purchaserDvatTradeName: sellerdata?.name_of_dealer ?? "",
        purchaserDvatTinNumber: sellerdata?.tin_number ?? "",
        status: "ACTIVE",
        office: dvat04.selectOffice ?? "Dadra_Nagar_Haveli",
        items: urn_respone.length,
        is_paid: is_paid,
        is_wallet: is_paid,
        paid_date: is_paid ? new Date() : null,
      },
    });

    const urnNumbers: string[] = urn_respone
      .map((sale) => sale.urn_number)
      .filter(
        (val): val is string => val !== null && val !== undefined && val !== "",
      );
    await prisma.daily_purchase.updateMany({
      where: {
        urn_number: {
          in: urnNumbers,
        },
        deletedAt: null,
        deletedById: null,
      },
      data: {
        payment_status: "PAID",
      },
    });

    return {
      status: true,
      message: "Payment successful via wallet",
      data: {
        old_wallet: oldWallet.toFixed(2),
        new_wallet: newWallet.toFixed(2),
        wallet_deduction: walletDeduction.toFixed(2),
      },
    };
  } catch (error) {
    return {
      status: false,
      message:
        error instanceof Error ? error.message : "Unknown error occurred",
    };
  }
};
