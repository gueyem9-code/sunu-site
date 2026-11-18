import { createClient } from "@supabase/supabase-js";

// Les variables NEXT_PUBLIC_* sont injectées dans le bundle au moment du build :
// après modification de .env.local, il faut relancer `npm run dev`.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl?.startsWith("http") || !supabaseAnonKey) {
  throw new Error(
    "Supabase n'est pas configuré : renseignez NEXT_PUBLIC_SUPABASE_URL et " +
      "NEXT_PUBLIC_SUPABASE_ANON_KEY dans .env.local, puis relancez `npm run dev`.",
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
