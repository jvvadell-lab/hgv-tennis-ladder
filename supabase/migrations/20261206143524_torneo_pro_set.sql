alter table public.torneo_categorias
  drop constraint torneo_categorias_formato_partido_check,
  add constraint torneo_categorias_formato_partido_check
    check (formato_partido in ('dos_sets_stb', 'un_set_6_tb', 'festival_4games', 'pro_set_8_tb'));

update public.torneo_categorias
set formato_partido = 'pro_set_8_tb'
where torneo_id = 'f22bc179-e632-4640-9fc4-f603b26da862'
  and es_infantil
  and nombre in ('Pelota Verde Intermedio', '12 años Niñas', '12 años Niños');
