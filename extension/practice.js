"use strict";
document.getElementById("test").addEventListener("click",()=>{
  document.getElementById("result").textContent="It worked. No trackpad required.";
});
document.getElementById("unfocus").addEventListener("click",()=>document.activeElement.blur());
