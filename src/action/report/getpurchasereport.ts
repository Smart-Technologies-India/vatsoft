"use server";

import prisma from "../../../prisma/database";
import { getCurrentDvatId } from "@/lib/auth";

interface PurchaseData {
  id: number;
  invoice_number: string;
  invoice_date: Date;
  seller_tin: string;
  seller_name: string;
  commodity: string;
  quantity: number;
  amount: string;
  vat_amount: string;
  total_amount: string;
  is_local: boolean;
}

export default async function getPurchaseReport(
  month?: number,
  year?: number,
): Promise<{
  status: boolean;
  message: string;
  data?: PurchaseData[];
}> {
  try {
    const dvat04Id = await getCurrentDvatId();

    if (!dvat04Id) {
      return {
        status: false,
        message: "DVAT registration not found",
      };
    }

    // Set default to current month and year if not provided
    const now = new Date();
    const targetMonth = month ?? now.getMonth() + 1; // 1-12
    const targetYear = year ?? now.getFullYear();

    // Calculate date range for the month
    const startDate = new Date(targetYear, targetMonth - 1, 1); // First day of month
    const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999); // Last day of month

    // Fetch purchase data from daily_purchase with relations filtered by month/year
    const purchaseData = await prisma.daily_purchase.findMany({
      where: {
        dvat04Id: dvat04Id,
        status: "ACTIVE",
        deletedAt: null,
        invoice_date: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        commodity_master: true,
        seller_tin_number: true,
      },
      orderBy: {
        invoice_date: "desc",
      },
    });

    // Format purchase data
    const formattedPurchase = purchaseData.map((item) => ({
      id: item.id,
      invoice_number: item.invoice_number || "-",
      invoice_date: item.invoice_date || new Date(),
      seller_tin: item.seller_tin_number?.tin_number || "-",
      seller_name: item.seller_tin_number?.name_of_dealer || "-",
      commodity: item.commodity_master?.product_name || "-",
      quantity: item.quantity || 0,
      amount: (item.amount || "0").toString(),
      vat_amount: (item.vatamount || "0").toString(),
      total_amount: (parseFloat(item.amount || "0") + parseFloat(item.vatamount || "0")).toFixed(2),
      is_local: item.is_local ?? false,
    }));

    return {
      status: true,
      message: "Purchase report fetched successfully",
      data: formattedPurchase,
    };
  } catch (error) {
    console.error("Error fetching purchase report:", error);
    return {
      status: false,
      message: "Failed to fetch purchase report",
    };
  }
}
