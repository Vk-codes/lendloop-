export default {
  providers: [
    {
      // Clerk JWT template named "convex" (see README setup step 3).
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};
