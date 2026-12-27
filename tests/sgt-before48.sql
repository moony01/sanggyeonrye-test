-- Synthetic empty database ONLY. Model the public catalog at the emergency boundary.
ALTER POLICY "Allow read for all" ON public.sgt_comments RENAME TO "Allow read";
ALTER POLICY "Allow insert for all" ON public.sgt_comments RENAME TO "Allow insert";
ALTER POLICY "Allow update for all" ON public.sgt_comments RENAME TO "Allow update";
ALTER POLICY "Allow delete for all" ON public.sgt_comments RENAME TO "Allow delete";
ALTER FUNCTION public.update_sgt_comment(integer, text, text) SET search_path = public;
ALTER FUNCTION public.delete_sgt_comment(integer, text) SET search_path = public;
GRANT SELECT (id, created_at, nickname, content, face_type, parent_id) ON public.sgt_comments TO anon, authenticated;
GRANT INSERT ON public.sgt_comments TO anon, authenticated;
GRANT USAGE ON SEQUENCE public.sgt_comments_id_seq TO anon, authenticated;

INSERT INTO public.sgt_comments(nickname,content,password) VALUES ('Archive','Public root','fixture');
INSERT INTO public.sgt_comments(nickname,content,password,parent_id) VALUES ('Archive','Public reply','fixture',1);
INSERT INTO public.sgt_comments(nickname,content,password)
SELECT 'Archive','Page ' || i,'fixture' FROM generate_series(1,10) i;
