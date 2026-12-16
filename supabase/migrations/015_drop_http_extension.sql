-- 015: the http extension was only needed once, to load 014 from GitHub. It is removed so the database can not call outside websites.
drop extension if exists http;
