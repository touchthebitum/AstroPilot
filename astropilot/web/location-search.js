"use strict";
(() => {
  const query=document.querySelector('#location-query'), button=document.querySelector('#location-search');
  const status=document.querySelector('#location-status'), results=document.querySelector('#location-results');
  const manual = document.querySelector('#location-manual');
  const latitude = document.querySelector('#site-latitude');
  manual.addEventListener('click', () => {
    document.querySelector('#site-options').open = true;
    latitude.closest('details').open = true;
    latitude.focus();
  });
  let sequence=0;
  query.addEventListener('input',()=>{sequence++;results.replaceChildren();status.textContent='';button.disabled=false;manual.hidden=true;});
  async function search(){
    const name=query.value.trim(), request=++sequence;results.replaceChildren();
    if(name.length<2){status.textContent='Saisissez au moins deux caractères.';return;}
    button.disabled=true;manual.hidden=true;status.textContent='Recherche de la localité…';
    try{
      const response=await fetch('/v1/locations?name='+encodeURIComponent(name),{cache:'no-store'});
      if(!response.ok)throw Error('unavailable');const data=await response.json();if(request!==sequence)return;
      manual.hidden = data.results.length > 0;
      status.textContent = data.results.length ? 'Choisissez le lieu correspondant.'
        : data.provider === 'NightMerit — localités de démonstration'
          ? 'Cette localité ne figure pas dans les exemples de démonstration. Essayez Saxon ou saisissez les coordonnées.'
          : 'Aucun lieu trouvé. Précisez le pays ou saisissez les coordonnées.';
      for(const place of data.results){
        const choice=document.createElement('button');choice.type='button';choice.className='secondary-button';choice.textContent=place.label;
        choice.addEventListener('click',()=>{
          latitude.value=place.latitude;
          document.querySelector('#site-longitude').value=place.longitude;
          renderSiteSummary();results.replaceChildren();status.textContent='Lieu choisi : '+place.label+'. Coordonnées approximatives ajoutées ; vous pouvez les corriger manuellement.';
        });results.append(choice);
      }
    } catch {
      if (request === sequence) {
        status.textContent = 'Recherche indisponible. Réessayez ou saisissez les coordonnées.';
        manual.hidden = false;
      }
    }
    finally{if(request===sequence)button.disabled=false;}
  }
  button.addEventListener('click',search);
  query.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();search();}});
})();
