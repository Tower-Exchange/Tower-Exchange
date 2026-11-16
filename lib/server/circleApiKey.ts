export const getCircleApiKey = () =>
  process.env.NEXT_PUBLIC_CIRCLE_API_KEY?.trim() || undefined;

export const getBorrowFeeRecipient = () =>
  process.env.EARN_BORROW_FEES_RECIPIENT?.trim() || undefined;
