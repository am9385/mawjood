-- run the ExpiryManager every 5 minutes (12.2, 17.5)
create extension if not exists pg_cron;
select cron.schedule('mawjood-expire-old', '*/5 * * * *', 'select public.expire_old()');
