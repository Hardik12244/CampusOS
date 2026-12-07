"use client";

import { useState } from "react";
import type { AssignmentRequestItem } from "@/lib/api";
import { MarketBiddingInsights } from "./MarketBiddingInsights";
import { ProviderBidSection } from "./ProviderBidSection";

export function MakerBiddingWorkspace({
  request,
  currentUserId,
}: {
  request: AssignmentRequestItem;
  currentUserId?: string;
}) {
  const [refreshSignal, setRefreshSignal] = useState(0);

  const isRequestCreator =
    currentUserId && request.requesterId ? request.requesterId === currentUserId : request.isOwner;

  if (isRequestCreator) {
    return null;
  }

  const showProposalSection = !(
    request.status === "AWARDED" &&
    request.isSelectedProvider &&
    request.agreement
  );

  return (
    <div className="space-y-6">
      {showProposalSection && (
        <ProviderBidSection
          request={request}
          currentUserId={currentUserId}
          onBidMutated={() => setRefreshSignal((n) => n + 1)}
        />
      )}
      <MarketBiddingInsights request={request} refreshSignal={refreshSignal} />
    </div>
  );
}
