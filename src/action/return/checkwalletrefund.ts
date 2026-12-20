"use server";

import { errorToString } from "@/utils/methods";
import { ApiResponseType, createResponse } from "@/models/response";
import prisma from "../../../prisma/database";
import { WalletStatus } from "@prisma/client";

interface CheckWalletRefundPayload {
  dvatId: number;
  returnId: number;
  month?: string;
  year?: string;
}

const CheckWalletRefund = async (
  payload: CheckWalletRefundPayload,
): Promise<ApiResponseType<boolean>> => {
  const functionname: string = CheckWalletRefund.name;

  try {
    // Check if there's an approved wallet refund for this return
    const walletRefund = await prisma.wallet_refund.findFirst({
      where: {
        dvatId: payload.dvatId,
        returnId: payload.returnId,
        status: WalletStatus.APPROVED,
        deleted_at: null,
      },
    });

    if (walletRefund && walletRefund.status === WalletStatus.APPROVED) {
      return createResponse({
        message: "Wallet refund is approved. Payment submission allowed.",
        functionname,
        data: true,
      });
    }

    return createResponse({
      message:
        "Kindly request refund of october excess payment from payment -> refunds return before filing november returns.",
      functionname,
      data: false,
    });
  } catch (e) {
    return createResponse({
      message: errorToString(e),
      functionname,
      data: false,
    });
  }
};

export default CheckWalletRefund;
