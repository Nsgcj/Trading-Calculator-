if(/(?:^#|&)\s*(?:invite_token|confirmation_token|recovery_token|access_token)=/.test(location.hash)){
 const page=new URL('./account/',import.meta.url);
 page.hash=location.hash;
 location.replace(page);
}
