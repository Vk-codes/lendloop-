export const CATEGORIES = ['Power tools','Garden','Kitchen','Camping','Cleaning','Automotive','Other'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CONDITIONS = ['Like new','Good','Fair','Worn but works'] as const;
