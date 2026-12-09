import { dvat04 } from "@prisma/client";
import { Modal } from "antd";
import { useRouter } from "next/navigation";
import ConvertDvat30A from "@/action/stock/convertdvat30a";
import GetDvat30AProgress from "@/action/stock/getdvat30aprogress";
import { toast } from "react-toastify";
import { useEffect, useRef, useState } from "react";
import ServerTime from "@/action/servertime";
import { GroupedDailyPurchase } from "@/action/stock/getuserdailypurchase";
import { useProgressSocket } from "@/hooks/useProgressSocket";

interface ConvertToDvat30Props {
  dvatdata: dvat04;
  dateFilter: {
    startDate: string;
    endDate: string;
  };
  dailyPurchase: GroupedDailyPurchase[];
  isModalOpen: boolean;
  setIsModalOpen: (isOpen: boolean) => void;
}

const ConvertToDvat30 = (props: ConvertToDvat30Props) => {
  const { dvatdata, dateFilter, dailyPurchase, isModalOpen, setIsModalOpen } =
    props;
  const router = useRouter();

  const [isPurchaseConfirmed, setIsPurchaseConfirmed] = useState(false);
  const [isFinalizingPurchase, setIsFinalizingPurchase] =
    useState<boolean>(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [finalizeProgress, setFinalizeProgress] = useState<{
    total: number;
    processed: number;
    percent: number;
    statusText: string;
  }>({
    total: 0,
    processed: 0,
    percent: 0,
    statusText: "Waiting...",
  });
  const { progress: socketProgress } = useProgressSocket(sessionId);
  const finalizePollingRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );

  // Update progress when socket emits
  useEffect(() => {
    if (socketProgress) {
      setFinalizeProgress(socketProgress);
    }
  }, [socketProgress]);

  const formatEligibilityDate = (date: Date): string => {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const toDateOnly = (date: Date): Date =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate());

  const getApplicablePeriodDate = (): Date => {
    const validDates = dailyPurchase
      .map((group) => toDateOnly(new Date(group.invoice_date)))
      .filter((date) => !Number.isNaN(date.getTime()))
      .sort((a, b) => a.getTime() - b.getTime());

    return validDates[0] ?? toDateOnly(ServerTime().data as Date);
  };

  const getMonthlyDueDate = (periodDate: Date): Date =>
    new Date(periodDate.getFullYear(), periodDate.getMonth() + 1, 5);

  const getQuarterlyDueDate = (periodDate: Date): Date => {
    const month = periodDate.getMonth();
    const year = periodDate.getFullYear();

    if (month <= 2) {
      return new Date(year, 3, 5); // Jan-Mar -> 5 Apr
    }
    if (month <= 5) {
      return new Date(year, 6, 5); // Apr-Jun -> 5 Jul
    }
    if (month <= 8) {
      return new Date(year, 9, 5); // Jul-Sep -> 5 Oct
    }

    return new Date(year + 1, 0, 5); // Oct-Dec -> 5 Jan next year
  };
  const canGenerateDvat30A = (): { allowed: boolean; message?: string } => {
    const today = toDateOnly(ServerTime().data as Date);
    const periodDate = getApplicablePeriodDate();
    const filingFrequency = dvatdata?.frequencyFilings?.toUpperCase();
    const dueDate =
      filingFrequency === "QUARTERLY"
        ? getQuarterlyDueDate(periodDate)
        : getMonthlyDueDate(periodDate);

    if (today >= dueDate) {
      return { allowed: true };
    }

    return {
      allowed: false,
      message: `Returns for a tax period shall be available for generation only on or after the 5th day of the month succeeding the applicable tax period. Next allowed date is ${formatEligibilityDate(dueDate)}.`,
    };
  };

  const Convertto30a = async () => {
    if (!dvatdata) {
      return toast.error("DVAT not found.");
    }

    const eligibility = canGenerateDvat30A();
    if (!eligibility.allowed) {
      return toast.error(eligibility.message);
    }

    // Generate unique session ID for this process (timestamp + random)
    const newSessionId = `dvat30a-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    setSessionId(newSessionId);

    const baselineProgressResponse = await GetDvat30AProgress({
      dvatid: dvatdata.id,
      startDate: dateFilter.startDate,
      endDate: dateFilter.endDate,
    });

    if (!baselineProgressResponse.status || !baselineProgressResponse.data) {
      return toast.error(
        baselineProgressResponse.message ||
          "Unable to start upload progress tracking.",
      );
    }

    const baselineConverted = baselineProgressResponse.data.convertedInRange;
    const pendingAtStart =
      baselineProgressResponse.data.totalInRange - baselineConverted;

    setFinalizeProgress({
      total: Math.max(0, pendingAtStart),
      processed: 0,
      percent: 0,
      statusText:
        pendingAtStart > 0
          ? "Starting batch upload..."
          : "No pending rows found for selected period.",
    });

    setIsFinalizingPurchase(true);

    try {
      const response = await ConvertDvat30A({
        dvatid: dvatdata.id,
        startDate: dateFilter.startDate,
        endDate: dateFilter.endDate,
        sessionId: newSessionId,
      });

      if (response.status && response.data) {
        // Update progress to 100% when complete
        setTimeout(() => {
          if (pendingAtStart > 0) {
            setFinalizeProgress({
              total: pendingAtStart,
              processed: pendingAtStart,
              percent: 100,
              statusText: "Upload completed successfully.",
            });
          }
        }, 500);
        
        toast.success(response.message);
        
        // Close modal after a short delay so user can see 100%
        setTimeout(() => {
          setIsModalOpen(false);
        }, 1500);
      } else {
        toast.error(response.message);
      }
    } finally {
      if (finalizePollingRef.current) {
        clearInterval(finalizePollingRef.current);
        finalizePollingRef.current = null;
      }
      setIsFinalizingPurchase(false);
      setSessionId(null);
      router.refresh();
    }
  };

  useEffect(() => {
    return () => {
      if (finalizePollingRef.current) {
        clearInterval(finalizePollingRef.current);
      }
    };
  }, []);

  return (
    <>
      <Modal
        title={
          <div className="text-rose-600 font-semibold text-base">
            ⚠️ IMPORTANT NOTICE – PURCHASE DATA FINALIZATION
          </div>
        }
        open={isModalOpen}
        onOk={Convertto30a}
        onCancel={() => {
          if (isFinalizingPurchase) return;
          setIsModalOpen(false);
          setIsPurchaseConfirmed(false);
        }}
        okText="Finalize Purchase Data"
        cancelText="Cancel"
        okButtonProps={{
          disabled: !isPurchaseConfirmed || isFinalizingPurchase,
          danger: true,
          loading: isFinalizingPurchase,
        }}
        cancelButtonProps={{ disabled: isFinalizingPurchase }}
        mask={{
          closable: !isFinalizingPurchase,
        }}
        closable={!isFinalizingPurchase}
        width={600}
      >
        <div className="py-3 space-y-4">
          <p className="text-sm text-gray-700">
            You are about to <strong>finalize all Purchase entries</strong> for
            the selected tax period.
          </p>

          <p className="text-sm text-gray-700">
            Please ensure that all Purchase invoices and transaction details
            have been entered correctly and verified carefully.
          </p>

          <div className="bg-amber-50 border-l-4 border-amber-500 p-3 rounded">
            <p className="text-sm font-semibold text-amber-800 mb-2">
              After clicking &quot;Finalize Purchase Data&quot;:
            </p>
            <ul className="text-sm text-amber-900 space-y-1">
              <li>❌ No new Purchase entries can be added.</li>
              <li>❌ Existing Purchase entries cannot be edited.</li>
              <li>❌ Existing Purchase entries cannot be deleted.</li>
              <li>❌ This action cannot be reversed through the system.</li>
            </ul>
          </div>

          <p className="text-sm text-gray-700 font-medium">
            This action should be performed only after completing and verifying
            all Purchase transactions for the tax period.
          </p>

          <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded">
            <p className="text-sm text-blue-900">
              Large uploads are processed in batches of 100 records to avoid
              timeout issues. For around 10,000 records, this may take
              approximately 2 to 4 minutes. Please wait until processing is
              complete.
            </p>
          </div>

          {isFinalizingPurchase && (
            <div className="mt-4 p-4 bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 rounded-lg shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className="animate-spin">
                    <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                  </div>
                  <p className="text-sm font-semibold text-indigo-900">
                    Processing Purchase Data...
                  </p>
                </div>
                <span className="text-xs font-medium text-indigo-700 bg-indigo-100 px-2.5 py-1 rounded-full">
                  Live Update
                </span>
              </div>

              <p className="text-xs text-indigo-700 mb-3 font-medium">
                ⚠️ Do not close or refresh this page. Processing is in progress.
              </p>

              {/* Modern Progress Bar */}
              <div className="mb-4">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-medium text-gray-700">
                    {finalizeProgress.statusText}
                  </span>
                  <span className="text-sm font-bold text-indigo-600">
                    {finalizeProgress.percent}%
                  </span>
                </div>
                <div className="relative w-full h-3 bg-gradient-to-r from-gray-200 to-gray-300 rounded-full overflow-hidden shadow-inner">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 via-blue-500 to-cyan-500 rounded-full transition-all duration-300 ease-out shadow-lg"
                    style={{ width: `${finalizeProgress.percent}%` }}
                  >
                    <div className="absolute inset-0 opacity-50 animate-pulse" />
                  </div>
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-3 gap-2 mb-3">
                <div className="bg-white rounded-lg p-2.5 border border-blue-100">
                  <p className="text-xs text-gray-600">Total Records</p>
                  <p className="text-lg font-bold text-indigo-600">{finalizeProgress.total}</p>
                </div>
                <div className="bg-white rounded-lg p-2.5 border border-green-100">
                  <p className="text-xs text-gray-600">Processed</p>
                  <p className="text-lg font-bold text-green-600">{finalizeProgress.processed}</p>
                </div>
                <div className="bg-white rounded-lg p-2.5 border border-orange-100">
                  <p className="text-xs text-gray-600">Remaining</p>
                  <p className="text-lg font-bold text-orange-600">{finalizeProgress.total - finalizeProgress.processed}</p>
                </div>
              </div>

              {/* Info Box */}
              <div className="bg-white rounded-lg p-3 border border-blue-100 text-xs text-gray-700 space-y-1">
                <p>📊 <span className="font-semibold">Processing Info:</span></p>
                <p>• Records are processed in batches of 100</p>
                <p>• Real-time progress updates via WebSocket connection</p>
                <p>• Large datasets (10,000+) may take 2-4 minutes</p>
              </div>
            </div>
          )}

          <div className="mt-4 p-3 bg-gray-50 border border-gray-300 rounded">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isPurchaseConfirmed}
                onChange={(e) => setIsPurchaseConfirmed(e.target.checked)}
                disabled={isFinalizingPurchase}
                className="mt-1 h-4 w-4 cursor-pointer"
              />
              <span className="text-sm text-gray-800">
                I confirm that all Purchase entries have been reviewed and
                verified. I understand that once finalized, no further
                additions, modifications, or deletions will be permitted.
              </span>
            </label>
          </div>
        </div>
      </Modal>
    </>
  );
};
export default ConvertToDvat30;
