create table school_stat_publications (
    school_id varchar(36) not null references schools(id),
    source_id varchar(48) not null,
    revision varchar(36) not null,
    primary key (school_id, source_id)
);
-- Keep each school's latest previously successful import, not another school's global publication.
insert into school_stat_publications(school_id,source_id,revision)
select school_id,source_id,revision from (
    select school_id,source_id,revision,row_number() over(partition by school_id,source_id order by created_at desc,id desc) as rn
    from import_jobs where status='SUCCEEDED' and revision is not null
) ranked where rn=1;
create index public_stats_revision on public_stats(source_id,revision);
create index chat_member_active on chat_sessions(member_id,ended,expires_at);
