"use server";

import prisma from "../../../prisma/database";
import { getCurrentUserId } from "@/lib/auth";

interface SalePurchaseData {
  sale: Array<{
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
  }>;
  purchase: Array<{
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
  }>;
}

export default async function getSalePurchaseReport(): Promise<{
  status: boolean;
  message: string;
  data?: SalePurchaseData;
}> {
  try {
    const userId = await getCurrentUserId();

    if (!userId) {
      return {
        status: false,
        message: "User not authenticated",
      };
    }

    // Get user's DVAT registration
    const dvat04 = await prisma.dvat04.findFirst({
      where: { createdById: userId },
    });

    if (!dvat04) {
      return {
        status: false,
        message: "DVAT registration not found",
      };
    }

    // Fetch sale data from daily_sale with relations
    const saleData = await prisma.daily_sale.findMany({
      where: {
        dvat04Id: dvat04.id,
        status: "ACTIVE",
        deletedAt: null,
      },
      include: {
        commodity_master: true,
        seller_tin_number: true,
      },
      orderBy: {
        invoice_date: "desc",
      },
    });

    // Fetch purchase data from daily_purchase with relations
    const purchaseData = await prisma.daily_purchase.findMany({
      where: {
        dvat04Id: dvat04.id,
        status: "ACTIVE",
        deletedAt: null,
      },
      include: {
        commodity_master: true,
        seller_tin_number: true,
      },
      orderBy: {
        invoice_date: "desc",
      },
    });

    // Format sale data
    const formattedSale = saleData.map((item) => ({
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
    }));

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
    }));

    return {
      status: true,
      message: "Sale and purchase report fetched successfully",
      data: {
        sale: formattedSale,
        purchase: formattedPurchase,
      },
    };
  } catch (error) {
    console.error("Error fetching sale purchase report:", error);
    return {
      status: false,
      message: "Failed to fetch sale purchase report",
    };
  }
}
