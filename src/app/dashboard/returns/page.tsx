"use client";

import { getAuthenticatedUserId } from "@/action/auth/getuserid";
import GetUserDvat04 from "@/action/dvat/getuserdvat";
import GetUser from "@/action/user/getuser";
import DashboardCards from "@/components/dashboard/cards/dashboardcard";
import { Dvat04Commodity, user } from "@prisma/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";

const Page = () => {
  const router = useRouter();
  const [userid, setUserid] = useState<number>(0);
  const [user, setUser] = useState<user>();

  const [commodity, setCommodity] = useState<Dvat04Commodity | null>(null);

  useEffect(() => {
    const init = async () => {
      const authResponse = await getAuthenticatedUserId();
      if (!authResponse.status || !authResponse.data) {
        toast.error(authResponse.message);
        return router.push("/");
      }
      setUserid(authResponse.data);

      const userresponse = await GetUser({
        id: authResponse.data,
      });
      if (userresponse.status && userresponse.data) {
        setUser(userresponse.data);
      }

      const dvatResponse = await GetUserDvat04();
      if (dvatResponse.status && dvatResponse.data) {
        setCommodity(dvatResponse.data.commodity);
      }
    };
    init();
  }, [userid]);

  return (
    <>
      <main className="bg-linear-to-l py-4 px-4 rounded-md mt-4  w-full xl:w-5/6 xl:mx-auto">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 justify-between items-center py-1  mx-auto gap-4">
          {[
            "SYSTEM",
            "ADMIN",
            "COMMISSIONER",
            "VATOFFICER_DNH",
            "JOINT_COMMISSIONER",
            "DY_COMMISSIONER",
            "VATOFFICER",
            "ASST_VAT_OFFICER",
            "INSPECTOR",
            "UDC",
            "LDC",
            "DATA_ENTRY_OPERATOR",
            "ACCOUNTANT",
            "CA",
          ].includes(user?.role!) && (
            <>
              <DashboardCards
                title="Track Filed Status"
                description="Monitor submitted VAT returns in real-time."
                link="/dashboard/returns/department-track-return-status"
              />
              <DashboardCards
                title="Track Pending Return"
                description="Monitor submitted VAT returns in real-time."
                link="/dashboard/returns/department-pending-return"
              />
              <DashboardCards
                title="Return Date"
                description="Change return date."
                link="/dashboard/returns/department-return-date"
              />
            </>
          )}
          {["USER"].includes(user?.role!) && (
            <>
              <DashboardCards
                title="Returns Dashboard"
                description="Access an overview of all your VAT return activities, deadlines, and notifications in one place."
                link="/dashboard/returns/returns-dashboard"
              />

              <DashboardCards
                title="Track Return Status"
                description="Monitor the progress and status of your submitted VAT returns in real-time."
                link="/dashboard/returns/track-return-status"
              />
              <DashboardCards
                title="Return Compliance"
                description="Check your VAT return compliance status and ensure all filings meet regulatory requirements."
                link={`/dashboard/returns/user-pending-return`}
              />
              <DashboardCards
                title="Commodity Master"
                description="Download and view commodity master data."
                link={`/dashboard/returns/commodity_master`}
              />
              {["FUEL", "OIDC", "MANUFACTURER", "WHOLESALER"].includes(
                commodity ?? "",
              ) && (
                <>
                  <DashboardCards
                    title="CFORM"
                    description="Check your CFORM status and ensure all filings meet regulatory requirements."
                    link={`/dashboard/returns/cform-status`}
                  />
                  <DashboardCards
                    title="FFORM"
                    description="Check your FFORM status and ensure all filings meet regulatory requirements."
                    link={`/dashboard/returns/fform-status`}
                  />

                  <DashboardCards
                    title="Credit/Debit Notes"
                    description="Manage credit and debit notes for your VAT records."
                    link={`/dashboard/returns/credit-debit-note`}
                  />
                </>
              )}
              {["OIDC"].includes(commodity ?? "") && (
                <>
                  <DashboardCards
                    title="Sale Purchase Report"
                    description="View your sale and purchase reports for VAT records."
                    link={`/dashboard/returns/sale-purchase-report`}
                  />
                </>
              )}
            </>
          )}
        </div>
      </main>
    </>
  );
};
export default Page;
