/* Applies the saved light/dark theme before the page paints (same switch as the main site). */
(function(){ var d=document.documentElement; try{ var t=localStorage.getItem('theme'); if(t==='dark'||t==='light'){ d.setAttribute('data-theme',t); } }catch(e){} })();
