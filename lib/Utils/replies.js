import { FORM_NATIVE_FLOW, parseFormAnswers } from './forms.js'
import { normalizeMessageContent } from './messages.js'
const GALAXY_NATIVE_FLOW = 'galaxy_message'

const asPlainRecord = (value) =>
	value && typeof value === 'object' && !Array.isArray(value) ? (value) : undefined

/**
 * Parses a WhatsApp Flow (`galaxy_message`) response carrying `wa_flow_response_params`
 * (WAWebGetGalaxyFlowCtaButton, WAWebSendGalaxyFlowResponseMessage).
 * Version 2 stores screens under `screens`; earlier versions store them under `response`.
 */
const parseGalaxyFlowResponse = (params) => {
	const root = asPlainRecord(params)
	const flowParams = asPlainRecord(root?.wa_flow_response_params)
	if (!flowParams || typeof flowParams.flow_id !== 'string' || typeof flowParams.response_message !== 'string') {
		return undefined
	}

	let body
	try {
		body = asPlainRecord(JSON.parse(flowParams.response_message))
	} catch {
		return undefined
	}

	if (!body) {
		return undefined
	}

	const screens = body.version === 2 ? body.screens : body.response
	if (!Array.isArray(screens)) {
		return undefined
	}

	const fields = []
	const answers = {}
	for (const screenEntry of screens) {
		const screen = asPlainRecord(screenEntry)
		if (!screen || typeof screen.id !== 'string' || !Array.isArray(screen.components)) {
			continue
		}

		for (const componentEntry of screen.components) {
			const component = asPlainRecord(componentEntry)
			if (
				!component ||
				typeof component.name !== 'string' ||
				component.name === '' ||
				typeof component.type !== 'string'
			) {
				continue
			}

			const sensitive = component.sensitive ?? component.isSensitive
			if (sensitive !== undefined && typeof sensitive !== 'boolean') {
				continue
			}

			let label
			if (component.label === undefined) {
				label = ''
			} else if (typeof component.label === 'string') {
				label = component.label
			} else {
				const labelRecord = asPlainRecord(component.label)
				if (!labelRecord) {
					continue
				}

				label = labelRecord
			}

			fields.push({
				screenId: screen.id,
				type: component.type,
				name: component.name,
				label,
				value: component.value,
				isSensitive: sensitive === true
			})
			Object.defineProperty(answers, component.name, {
				value: component.value,
				enumerable: true,
				writable: true,
				configurable: true
			})
		}
	}

	return {
		flowId: flowParams.flow_id,
		flowName: typeof flowParams.flow_name === 'string' ? flowParams.flow_name : '',
		title: typeof flowParams.title === 'string' ? flowParams.title : '',
		fields,
		answers
	}
}

const isWebMessageInfo = (value) =>
	'key' in value || 'message' in value

/**
 * Reads what someone chose on buttons, a list, a template, a carousel or a native flow.
 *
 * @param message - a message from `messages.upsert`, or its content
 * @returns the choice, or `undefined` if the message isn't one
 */
export const getInteractiveResponse = (
	message
) => {
	if (!message) {
		return undefined
	}

	const content = normalizeMessageContent(isWebMessageInfo(message) ? message.message : message)
	if (!content) {
		return undefined
	}

	const quoted = (contextInfo) => ({
		quotedId: contextInfo?.stanzaId ?? undefined,
		quotedParticipant: contextInfo?.participant ?? undefined
	})

	if (content.buttonsResponseMessage) {
		const res = content.buttonsResponseMessage
		return {
			type: 'buttons',
			id: res.selectedButtonId ?? '',
			text: res.selectedDisplayText ?? '',
			...quoted(res.contextInfo)
		}
	}

	if (content.templateButtonReplyMessage) {
		const res = content.templateButtonReplyMessage
		return {
			type: 'template',
			id: res.selectedId ?? '',
			text: res.selectedDisplayText ?? '',
			index: res.selectedIndex ?? 0,
			carouselCardIndex: res.selectedCarouselCardIndex ?? undefined,
			...quoted(res.contextInfo)
		}
	}

	if (content.listResponseMessage) {
		const res = content.listResponseMessage
		return {
			type: 'list',
			id: res.singleSelectReply?.selectedRowId ?? '',
			title: res.title ?? '',
			description: res.description ?? undefined,
			...quoted(res.contextInfo)
		}
	}

	if (content.interactiveResponseMessage) {
		const res = content.interactiveResponseMessage
		const flow = res.nativeFlowResponseMessage
		let params
		try {
			params = flow?.paramsJson ? JSON.parse(flow.paramsJson) : undefined
		} catch {
			params = undefined
		}

		const id =
			params && typeof params === 'object' && typeof (params).id === 'string'
				? (params).id
				: undefined
		const flowResponse = flow?.name === GALAXY_NATIVE_FLOW ? parseGalaxyFlowResponse(params) : undefined
		return {
			type: 'native_flow',
			name: flow?.name ?? '',
			version: flow?.version ?? undefined,
			paramsJson: flow?.paramsJson ?? undefined,
			params,
			...(flow?.name === FORM_NATIVE_FLOW ? { answers: parseFormAnswers(params) } : {}),
			...(flowResponse ? { flowResponse } : {}),
			id,
			text: res.body?.text ?? '',
			...quoted(res.contextInfo)
		}
	}

	return undefined
}
