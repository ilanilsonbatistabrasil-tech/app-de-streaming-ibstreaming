-- Exclusão de títulos restrita a administradores.
-- A operação é atômica e remove somente registros dependentes do título informado.
CREATE OR REPLACE FUNCTION public.delete_title_admin(p_title_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem excluir títulos.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.titles WHERE id = p_title_id
  ) THEN
    RAISE EXCEPTION 'Título não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Dados pessoais vinculados ao conteúdo são removidos junto com o título.
  DELETE FROM public.my_list WHERE title_id = p_title_id;
  DELETE FROM public.progress WHERE title_id = p_title_id;

  -- Metadados e associações administrativas do catálogo.
  DELETE FROM public.title_rights WHERE title_id = p_title_id;
  DELETE FROM public.title_media WHERE title_id = p_title_id;
  DELETE FROM public.title_streaming_services WHERE title_id = p_title_id;
  DELETE FROM public.title_catalog_metadata WHERE title_id = p_title_id;

  DELETE FROM public.titles WHERE id = p_title_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_title_admin(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_title_admin(bigint) TO authenticated;
