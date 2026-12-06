import { useState } from "react";

interface PaymentState {
  isWalletPaymentLoading: boolean;
  walletBalance: number;
  isWalletConfirmModalOpen: boolean;
  isPaid: boolean;
}

interface PaymentActions {
  setIsWalletPaymentLoading: (value: boolean) => void;
  setWalletBalance: (value: number) => void;
  setIsWalletConfirmModalOpen: (value: boolean) => void;
  setIsPaid: (value: boolean) => void;
}

export const usePaymentState = (): PaymentState & PaymentActions => {
  const [isWalletPaymentLoading, setIsWalletPaymentLoading] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [isWalletConfirmModalOpen, setIsWalletConfirmModalOpen] =
    useState(false);
  const [isPaid, setIsPaid] = useState(false);

  return {
    isWalletPaymentLoading,
    walletBalance,
    isWalletConfirmModalOpen,
    isPaid,
    setIsWalletPaymentLoading,
    setWalletBalance,
    setIsWalletConfirmModalOpen,
    setIsPaid,
  };
};
