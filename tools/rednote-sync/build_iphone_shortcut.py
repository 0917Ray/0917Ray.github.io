#!/usr/bin/env python3
"""Generate and Apple-sign the iPhone/macOS 'Rednote Follower Sync' Shortcut (.shortcut).

Behavior of the generated Shortcut (with Zero Text-to-Number Coercion & Human Review):
1. Takes a screenshot, runs native offline Live Text OCR, and matches the follower
   integer next to '粉丝' / '粉丝数'.
2. If a follower number was recognized on screen:
   - Opens a 1-tap Review Menu showing '识别到粉丝数：<FOLLOWERS>，请人工检阅：'
     * '✅ 确认无误，立即推送' -> approves and pushes immediately (no typing needed).
     * '✏️ 识别有误，手动重新输入' -> opens a clean numeric keypad to enter the corrected count.
     * Built-in '取消' -> aborts without pushing anything.
3. If no follower number was found on screen (e.g. run from Shortcuts app or Home Screen):
   - Opens a clean numeric keypad (with no pre-fill conversion) to type the count directly.
4. Dispatches the approved follower count to GitHub Actions (`rednote_sync.yml`)
   and displays a confirmation notification.
"""

from __future__ import annotations

import plistlib
import subprocess
import uuid
from pathlib import Path


def new_uuid() -> str:
    return str(uuid.uuid4()).upper()


def wf_str(text: str) -> dict:
    return {
        "Value": {
            "string": text,
            "attachmentsByRange": {},
        },
        "WFSerializationType": "WFTextTokenString",
    }


def wf_tokens(parts: list) -> dict:
    """Build WFTextTokenString with UTF-16 code-unit offsets (supports Chinese & ASCII)."""
    buf = []
    attachments = {}
    offset = 0
    for part in parts:
        if isinstance(part, str):
            buf.append(part)
            offset += len(part.encode("utf-16-le")) // 2
        elif isinstance(part, dict):
            buf.append("\ufffc")
            attachments[f"{{{offset}, 1}}"] = part
            offset += 1
        else:
            raise TypeError(f"Unsupported token part: {part!r}")
    return {
        "Value": {
            "string": "".join(buf),
            "attachmentsByRange": attachments,
        },
        "WFSerializationType": "WFTextTokenString",
    }


def action_output_ref(output_uuid: str, output_name: str) -> dict:
    return {
        "OutputName": output_name,
        "OutputUUID": output_uuid,
        "Type": "ActionOutput",
    }


def var_ref(var_name: str) -> dict:
    return {
        "Type": "Variable",
        "VariableName": var_name,
    }


def attachment_param(ref_dict: dict) -> dict:
    return {
        "Value": ref_dict,
        "WFSerializationType": "WFTextTokenAttachment",
    }


def build_workflow_plist() -> dict:
    uuid_token_text = new_uuid()
    uuid_screenshot = new_uuid()
    uuid_ocr = new_uuid()
    uuid_regex_match = new_uuid()
    uuid_count_matches = new_uuid()
    uuid_if_group = new_uuid()
    uuid_first_item = new_uuid()
    uuid_clean_digits = new_uuid()
    uuid_menu_group = new_uuid()
    uuid_ask_correct = new_uuid()
    uuid_ask_manual = new_uuid()
    uuid_json_body = new_uuid()
    uuid_dispatch = new_uuid()

    # Prioritizes "<num> 粉丝" BEFORE "粉丝数 <num>" so "128 关注 3210 粉丝 31531 获赞与收藏"
    # always matches "3210 粉丝" instead of bridging "粉丝 31531"!
    ocr_regex = r"(?:(\d{1,3}(?:,\d{3})+|\d{3,9})\s*(?:粉丝数|粉丝)|(?:粉丝数|总粉丝|粉丝总量)[\s:：]*(\d{1,3}(?:,\d{3})+|\d{3,9}))"

    menu_opt_approve = "✅ 确认无误，立即推送"
    menu_opt_edit = "✏️ 识别有误，手动矫正数字"

    actions = [
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.comment",
            "WFWorkflowActionParameters": {
                "WFCommentActionText": (
                    "Rednote (小红书) 粉丝数识别 + 人工检阅确认后同步至 GitHub (0917Ray.github.io)\n"
                    "• 识别到粉丝数时：弹出菜单显示识别结果，点「确认无误」一键推送，或点「手动矫正」修改后再推送。\n"
                    "• 未在小红书页面时：直接弹出纯数字键盘供手动输入后推送。"
                ),
            },
        },
        # 1. Token holder (ActionIndex = 1, bound to Import Question)
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.gettext",
            "WFWorkflowActionParameters": {
                "UUID": uuid_token_text,
                "WFTextActionText": "PASTE_GITHUB_FINE_GRAINED_PAT_HERE",
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.setvariable",
            "WFWorkflowActionParameters": {
                "WFInput": attachment_param(action_output_ref(uuid_token_text, "Text")),
                "WFVariableName": "GH_TOKEN",
            },
        },
        # 2. Take screenshot & run native offline Live Text OCR
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.takescreenshot",
            "WFWorkflowActionParameters": {
                "UUID": uuid_screenshot,
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.extracttextfromimage",
            "WFWorkflowActionParameters": {
                "UUID": uuid_ocr,
                "WFImage": attachment_param(action_output_ref(uuid_screenshot, "Screenshot")),
            },
        },
        # 3. Match exact follower integer near '粉丝' / '粉丝数'
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.text.match",
            "WFWorkflowActionParameters": {
                "UUID": uuid_regex_match,
                "WFMatchTextCaseSensitive": False,
                "WFMatchTextPattern": ocr_regex,
                "text": wf_tokens([action_output_ref(uuid_ocr, "Text from Image")]),
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.count",
            "WFWorkflowActionParameters": {
                "Input": attachment_param(action_output_ref(uuid_regex_match, "Matches")),
                "UUID": uuid_count_matches,
                "WFCountType": "Items",
            },
        },
        # 4. Branch: Did OCR recognize a follower count?
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.conditional",
            "WFWorkflowActionParameters": {
                "GroupingIdentifier": uuid_if_group,
                "WFCondition": 2,  # Is Greater Than
                "WFConditionalActionString": "0",
                "WFControlFlowMode": 0,  # If
                "WFInput": {
                    "Type": "Variable",
                    "Variable": attachment_param(action_output_ref(uuid_count_matches, "Count")),
                },
                "WFNumberValue": 0,
            },
        },
        # 4a. Extract digits into FOLLOWERS, then present 1-tap Human Review Menu
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.getitemfromlist",
            "WFWorkflowActionParameters": {
                "UUID": uuid_first_item,
                "WFInput": attachment_param(action_output_ref(uuid_regex_match, "Matches")),
                "WFItemSpecifier": "First Item",
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.text.replace",
            "WFWorkflowActionParameters": {
                "UUID": uuid_clean_digits,
                "WFInput": wf_tokens([action_output_ref(uuid_first_item, "Item from List")]),
                "WFReplaceTextFind": r"[^\d]",
                "WFReplaceTextRegularExpression": True,
                "WFReplaceTextReplace": "",
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.setvariable",
            "WFWorkflowActionParameters": {
                "WFInput": attachment_param(action_output_ref(uuid_clean_digits, "Updated Text")),
                "WFVariableName": "FOLLOWERS",
            },
        },
        # Human Review Menu (no default-number coercion!)
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.choosefrommenu",
            "WFWorkflowActionParameters": {
                "GroupingIdentifier": uuid_menu_group,
                "WFControlFlowMode": 0,
                "WFMenuItems": [menu_opt_approve, menu_opt_edit],
                "WFMenuPrompt": wf_tokens(
                    [
                        "识别到小红书粉丝数：",
                        var_ref("FOLLOWERS"),
                        "（请人工检阅）",
                    ]
                ),
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.choosefrommenu",
            "WFWorkflowActionParameters": {
                "GroupingIdentifier": uuid_menu_group,
                "WFControlFlowMode": 1,
                "WFMenuItemTitle": menu_opt_approve,
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.choosefrommenu",
            "WFWorkflowActionParameters": {
                "GroupingIdentifier": uuid_menu_group,
                "WFControlFlowMode": 1,
                "WFMenuItemTitle": menu_opt_edit,
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.ask",
            "WFWorkflowActionParameters": {
                "UUID": uuid_ask_correct,
                "WFAskActionAllowsDecimalNumbers": False,
                "WFAskActionAllowsNegativeNumbers": False,
                "WFAskActionPrompt": "请输入矫正后的精确粉丝整数：",
                "WFInputType": "Number",
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.setvariable",
            "WFWorkflowActionParameters": {
                "WFInput": attachment_param(action_output_ref(uuid_ask_correct, "Provided Input")),
                "WFVariableName": "FOLLOWERS",
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.choosefrommenu",
            "WFWorkflowActionParameters": {
                "GroupingIdentifier": uuid_menu_group,
                "WFControlFlowMode": 2,
            },
        },
        # 4b. Otherwise (screen had no '粉丝' text): prompt directly with numeric keypad
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.conditional",
            "WFWorkflowActionParameters": {
                "GroupingIdentifier": uuid_if_group,
                "WFControlFlowMode": 1,  # Otherwise
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.ask",
            "WFWorkflowActionParameters": {
                "UUID": uuid_ask_manual,
                "WFAskActionAllowsDecimalNumbers": False,
                "WFAskActionAllowsNegativeNumbers": False,
                "WFAskActionPrompt": "当前画面未识别到粉丝字样，请直接输入精确粉丝整数：",
                "WFInputType": "Number",
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.setvariable",
            "WFWorkflowActionParameters": {
                "WFInput": attachment_param(action_output_ref(uuid_ask_manual, "Provided Input")),
                "WFVariableName": "FOLLOWERS",
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.conditional",
            "WFWorkflowActionParameters": {
                "GroupingIdentifier": uuid_if_group,
                "WFControlFlowMode": 2,  # End If
            },
        },
        # 5. Build JSON payload & POST to GitHub Actions workflow_dispatch
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.gettext",
            "WFWorkflowActionParameters": {
                "UUID": uuid_json_body,
                "WFTextActionText": wf_tokens(
                    [
                        '{"ref":"main","inputs":{"followers":"',
                        var_ref("FOLLOWERS"),
                        '","force":"true","source":"iphone-reviewed"}}',
                    ]
                ),
            },
        },
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.downloadurl",
            "WFWorkflowActionParameters": {
                "Advanced": True,
                "ShowHeaders": True,
                "UUID": uuid_dispatch,
                "WFHTTPBodyType": "File",
                "WFHTTPHeaders": {
                    "Value": {
                        "WFDictionaryFieldValueItems": [
                            {
                                "WFItemType": 0,
                                "WFKey": wf_str("Accept"),
                                "WFValue": wf_str("application/vnd.github+json"),
                            },
                            {
                                "WFItemType": 0,
                                "WFKey": wf_str("Authorization"),
                                "WFValue": wf_tokens(["Bearer ", var_ref("GH_TOKEN")]),
                            },
                            {
                                "WFItemType": 0,
                                "WFKey": wf_str("X-GitHub-Api-Version"),
                                "WFValue": wf_str("2022-11-28"),
                            },
                            {
                                "WFItemType": 0,
                                "WFKey": wf_str("Content-Type"),
                                "WFValue": wf_str("application/json"),
                            },
                        ]
                    },
                    "WFSerializationType": "WFDictionaryFieldValue",
                },
                "WFHTTPMethod": "POST",
                "WFRequestVariable": attachment_param(action_output_ref(uuid_json_body, "Text")),
                "WFURL": "https://api.github.com/repos/0917Ray/0917Ray.github.io/actions/workflows/rednote_sync.yml/dispatches",
            },
        },
        # 6. Show banner notification
        {
            "WFWorkflowActionIdentifier": "is.workflow.actions.notification",
            "WFWorkflowActionParameters": {
                "WFNotificationActionBody": wf_tokens(
                    [
                        "已核对并同步粉丝数：",
                        var_ref("FOLLOWERS"),
                    ]
                ),
                "WFNotificationActionTitle": "Rednote Follower Sync",
            },
        },
    ]

    return {
        "WFWorkflowClientVersion": "2302.0.4",
        "WFWorkflowMinimumClientVersion": 1113,
        "WFWorkflowMinimumClientVersionString": "1113",
        "WFWorkflowIcon": {
            "WFWorkflowIconStartColor": 4282601983,
            "WFWorkflowIconGlyphNumber": 59771,
        },
        "WFWorkflowTypes": ["NCWidget", "ActionExtension"],
        "WFWorkflowInputContentItemClasses": ["WFImageContentItem", "WFStringContentItem"],
        "WFWorkflowImportQuestions": [
            {
                "ActionIndex": 1,
                "Category": "Parameter",
                "DefaultValue": "",
                "ParameterKey": "WFTextActionText",
                "Text": "粘贴你的 GitHub Fine-grained Personal Access Token（仅需 0917Ray.github.io 仓库的 Actions: Read and write 权限）：",
            }
        ],
        "WFWorkflowActions": actions,
    }


def main() -> int:
    out_dir = Path(__file__).resolve().parent
    unsigned_path = out_dir / ".unsigned-rednote-sync.shortcut"
    signed_path = out_dir / "Rednote-Follower-Sync.shortcut"

    wf = build_workflow_plist()
    unsigned_path.write_bytes(plistlib.dumps(wf, fmt=plistlib.FMT_BINARY))

    try:
        subprocess.run(
            [
                "/usr/bin/shortcuts",
                "sign",
                "--mode",
                "anyone",
                "--input",
                str(unsigned_path),
                "--output",
                str(signed_path),
            ],
            check=True,
        )
        print(f"Signed Apple Shortcut written to: {signed_path}")
    finally:
        unsigned_path.unlink(missing_ok=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
