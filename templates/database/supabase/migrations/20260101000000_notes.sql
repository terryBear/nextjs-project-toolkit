CREATE TABLE IF NOT EXISTS public.notes (
  id text PRIMARY KEY,
  body text NOT NULL,
  owner_id uuid DEFAULT auth.uid()
);
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.notes TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notes TO authenticated;
DROP POLICY IF EXISTS own_notes ON public.notes;
CREATE POLICY own_notes ON public.notes FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
