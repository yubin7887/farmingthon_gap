alter table members alter column school_id drop not null;
alter table members add constraint member_school_scope check (
    (role = 'PLATFORM_ADMIN' and school_id is null and class_id is null)
    or (role <> 'PLATFORM_ADMIN' and school_id is not null)
);
update members set enabled=false, approved=false, auth_epoch=auth_epoch+1
where role='TEST_OPERATOR' or school_id='safety-fixture-school';
update invitations set revoked=true
where role in ('TEST_OPERATOR','PLATFORM_ADMIN') or school_id='safety-fixture-school';
update members set totp_secret=null, totp_last=-1 where totp_secret is not null;
