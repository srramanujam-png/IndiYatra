// Data-access layer. The functions live in ./api, grouped by topic; this file
// re-exports them so existing `from "../lib/auth"` imports keep working.
// New code can import from the topic file directly.
export * from "./api/client";
export * from "./api/account";    // sign-in, profile, share messages
export * from "./api/passwordReset"; // forgot password
export * from "./api/progress";   // lesson completions and resume position
export * from "./api/saved";      // likes, bookmarks and their pairing rules
export * from "./api/courses";    // course tree
export * from "./api/quiz";       // quizzes, attempts, question editing/import
export * from "./api/comments";   // snippet comments and moderation
export * from "./api/editorial";  // drafts, roles, images
export * from "./api/admin";      // admin tabs: users, badges, tokens, taxonomy, ordering
export * from "./api/importer";   // Excel import
