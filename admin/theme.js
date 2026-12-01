/* Applies the saved light/dark theme before the page paints (same switch as the main site). */
(function(){ var d=document.documentElement; try{ var t=localStorage.getItem('theme'); if(t==='dark'||t==='light'){ d.setAttribute('data-theme',t); } }catch(e){} })();
/* Never show the admin panel inside another site's frame, where a page on top could trick your clicks
   (clickjacking). GitHub Pages cannot send the header that forbids framing, so the page hides itself and
   admin.js stops before using the saved key. */
if (window.top !== window.self) document.documentElement.style.display = 'none';
