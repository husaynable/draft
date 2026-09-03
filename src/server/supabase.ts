import { createClient } from '@supabase/supabase-js';
import { Database } from '../../supabase/functions/_shared/database.types';

export const CURRENT_SEASON = '2026-2027';

export const supabase = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_API_KEY,
);
