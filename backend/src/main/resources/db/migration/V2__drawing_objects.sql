alter table journal add column object_key varchar(100);
create table drawing_delete_queue (object_key varchar(100) primary key, queued_at timestamp with time zone not null);
