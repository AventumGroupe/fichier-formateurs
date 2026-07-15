const { isAuthenticated } = require('../shared/auth');

const PROMPT = "Tu es un assistant qui extrait les informations d'un CV à partir d'une image. "
  + "Réponds UNIQUEMENT avec un objet JSON valide, sans texte avant ni après, sans balises markdown. "
  + "Le JSON doit avoir exactement ces clés : nom, prenom, telephone, email, ville, "
  + "departement (nom du département français avec son code entre parenthèses, ex: \"Rhône (69)\"), "
  + "region (nom de la région française correspondante), "
  + "specialite (si un intitulé de spécialité apparaît clairement dans le titre ou l'en-tête du CV, ex: \"Hygiène alimentaire\", sinon chaîne vide), "
  + "commentaire (un résumé synthétique en 2-3 phrases : expérience, compétences clés, formations dispensées), "
  + "a_une_photo (true si une photo/portrait de la personne apparaît sur le document, sinon false), "
  + "photo_zone (uniquement si a_une_photo est true : objet avec xMin, yMin, xMax, yMax, les coordonnées du rectangle englobant la photo en fractions décimales de 0 à 1 par rapport à la largeur/hauteur totale de l'image ; sinon null). "
  + "Si une information est absente ou illisible, mets une chaîne vide \"\". "
  + "Déduis le département et la région à partir de la ville si elle est identifiable ; sinon laisse ces champs vides.";

module.exports = async function (context, req) {
  if (!isAuthenticated(req)) {
    context.res = { status: 401, body: { error: 'Non authentifié.' } };
    return;
  }

  const imageDataUrl = req.body && req.body.image;
  if (!imageDataUrl) {
    context.res = { status: 400, body: { error: 'Image manquante.' } };
    return;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    context.res = { status: 500, body: { error: "Clé ANTHROPIC_API_KEY manquante dans la configuration Azure." } };
    return;
  }

  const base64 = imageDataUrl.includes(',') ? imageDataUrl.split(',')[1] : imageDataUrl;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-5',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } },
            { type: 'text', text: PROMPT }
          ]
        }]
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error((data && data.error && data.error.message) || `Erreur API Claude (HTTP ${response.status})`);
    }
    const textBlock = (data.content || []).find(b => b.type === 'text');
    if (!textBlock) throw new Error('Réponse inattendue du modèle (aucun bloc texte).');

    let clean = textBlock.text.trim();
    clean = clean.replace(/^```json/i, '').replace(/^```/, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(clean);

    context.res = { status: 200, body: parsed };
  } catch (e) {
    context.log.error(e);
    context.res = { status: 500, body: { error: "Échec de l'extraction : " + e.message } };
  }
};
