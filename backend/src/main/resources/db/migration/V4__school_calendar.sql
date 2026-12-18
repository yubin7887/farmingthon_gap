alter table schools add column neis_office varchar(3);
alter table schools add column neis_school varchar(7);
create index members_school_class on members(school_id,class_id);
