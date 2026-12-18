"use server";

import { getCurrentDvatId, getCurrentUserId } from "@/lib/auth";
import { ApiResponseType, createResponse } from "@/models/response";
import {
  commodity_master,
  refinery,
  refinery_sale,
  tin_number_master,
  challan,
} from "@prisma/client";
import prisma from "../../../prisma/database";
import { errorToString } from "@/utils/methods";

export type AllRefinerySale = refinery_sale & {
  commodity_master: commodity_master;
  refinery: refinery;
  seller_tin_number: tin_number_master;
  challan: challan | null;
};

const GetAllRefinerySale = async (): Promise<
  ApiResponseType<Array<AllRefinerySale> | null>
> => {
  const functionname = GetAllRefinerySale.name;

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
      },
      select: {
        tin_master_id: true,
      },
    });

    if (!currentDvat) {
      return createResponse({
        message: "Current DVAT profile not found.",
        functionname,
      });
    }

    const refinerySales = await prisma.refinery_sale.findMany({
      where: {
        deletedAt: null,
        deletedById: null,
        status: "ACTIVE",
        seller_tin_numberId: currentDvat.tin_master_id,
      },
      include: {
        commodity_master: true,
        refinery: true,
        seller_tin_number: true,
        challan: true,
      },
      orderBy: [{ invoice_date: "desc" }, { id: "desc" }],
    });

    return createResponse({
      message: "All refinery sales fetched successfully.",
      functionname,
      data: refinerySales,
    });
  } catch (error) {
    return createResponse({
      message: errorToString(error),
      functionname,
    });
  }
};

export default GetAllRefinerySale;
