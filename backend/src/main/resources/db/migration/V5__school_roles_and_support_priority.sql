-- Retire legacy moderators without promoting them or leaving their sessions usable.
update members set enabled=false,approved=false,auth_epoch=auth_epoch+1,totp_secret=null where role='MODERATOR';
update invitations set revoked=true where role='MODERATOR';
alter table support_requests add column urgency varchar(16) not null default 'STANDARD' check (urgency in ('STANDARD','QUICK_CHECK'));
create index support_teacher_work on support_requests(teacher_id,status,urgency,created_at);
