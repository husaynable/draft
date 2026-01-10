import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Database } from '../../shared/database';

@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  private supabase: SupabaseClient<Database>;

  constructor() {
    this.supabase = createClient<Database>(
      import.meta.env['VITE_SUPABASE_URL'],
      import.meta.env['VITE_SUPABASE_ANON_KEY']
    );
  }

  get client() {
    return this.supabase;
  }
}
