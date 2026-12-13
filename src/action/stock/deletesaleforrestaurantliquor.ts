"use server";
import { getCurrentUserId } from "@/lib/auth";
import { errorToString } from "@/utils/methods";
import { ApiResponseType, createResponse } from "@/models/response";
import { daily_sale } from "@prisma/client";
import prisma from "../../../prisma/database";

interface DeleteSaleForRestaurantLiquorPayload {
  ids: number[];
}

const DeleteSaleForRestaurantLiquor = async (
  payload: DeleteSaleForRestaurantLiquorPayload,
): Promise<ApiResponseType<daily_sale[] | null>> => {
  const functionname: string = DeleteSaleForRestaurantLiquor.name;

  try {
    const currentUserId = await getCurrentUserId();
    if (!currentUserId) {
      return {
        status: false,
        data: null,
        message: "Not authenticated. Please login.",
        functionname,
      } as any;
    }

    const result: daily_sale[] = await prisma.$transaction(async (prisma) => {
      const deletedItems: daily_sale[] = [];

      for (const id of payload.ids) {
        // Find and delete the sale entry
        const saleItem = await prisma.daily_sale.findFirst({
          where: {
            id,
            deletedAt: null,
            deletedById: null,
            status: "ACTIVE",
          },
        });

        if (!saleItem) {
          continue;
        }

        // Check if item is not accepted
        if (saleItem.is_accept) {
          continue;
        }

        // Soft delete the daily_sale entry
        const updatedSale = await prisma.daily_sale.update({
          where: { id: saleItem.id },
          data: {
            updatedById: currentUserId,
            deletedById: currentUserId,
            deletedAt: new Date(),
            status: "INACTIVE",
          },
        });

        deletedItems.push(updatedSale);
      }

      return deletedItems;
    });

    return createResponse({
      message: `${result.length} sale item(s) deleted successfully.`,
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

export default DeleteSaleForRestaurantLiquor;

