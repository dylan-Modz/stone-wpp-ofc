/** Monta os parâmetros reais de oferta Native Flow, preservando os demais parâmetros. */
export function offerParameters(offer, existing = '{}') {
    if (!offer || typeof offer !== 'object' || Array.isArray(offer) ||
        typeof offer.text !== 'string' || !offer.text.trim()) throw new TypeError('Informe o título da oferta');
    const copyCode = offer.copyCode;
    const url = offer.url;
    if (copyCode !== undefined && (typeof copyCode !== 'string' || !copyCode.trim())) throw new TypeError('Código da oferta inválido');
    if (url !== undefined) {
        if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) throw new TypeError('Informe uma URL HTTP ou HTTPS');
        const parsed = new URL(url);
        if (parsed.username || parsed.password) throw new TypeError('A URL da oferta não pode conter credenciais');
    }
    if (!copyCode && !url) throw new TypeError('Informe um código ou link para a oferta');
    const expiration = offer.expirationTime instanceof Date ? offer.expirationTime.getTime() : offer.expirationTime;
    if (expiration !== undefined && (!Number.isSafeInteger(expiration) || expiration <= Date.now()))
        throw new RangeError('A expiração deve ser uma data futura em milissegundos');
    const previous = JSON.parse(existing);
    if (!previous || typeof previous !== 'object' || Array.isArray(previous)) throw new TypeError('messageParamsJson deve conter um objeto JSON');
    return JSON.stringify({
        ...previous,
        limited_time_offer: {
            text: offer.text.trim(),
            url: url || '',
            ...(copyCode !== undefined ? { copy_code: copyCode } : {}),
            ...(expiration !== undefined ? { expiration_time: expiration } : {})
        }
    });
}
export function offerFallbackText(text, offer) {
    // O cliente Web pode não renderizar o cartão. Não esconde código/link nem validade.
    const fallback = [
        offer.text.trim(),
        offer.copyCode || offer.url,
        ...(offer.expirationTime !== undefined ? ['Válido até: ' + new Date(offer.expirationTime).toISOString()] : [])
    ].join('\n');
    return [text, fallback].filter(Boolean).join('\n\n');
}
export function locationButton(text) {
    return { name: 'send_location', buttonParamsJson: JSON.stringify(text ? { display_text: text } : {}) };
}
