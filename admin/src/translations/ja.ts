const ja = {
  plugin: {
    name: 'UI ナビゲーション',
    section: {
      name: 'ナビゲーションプラグイン',
      item: '設定',
    },
  },
  header: {
    title: 'ナビゲーション',
    description: 'サイトのナビゲーションを定義します',
    meta: 'ID: { id }、スラッグ: { key }',
    action: {
      newItem: '新しい項目',
      manage: '管理',
      collapseAll: 'すべて折りたたむ',
      expandAll: 'すべて展開',
    },
  },
  submit: {
    cta: {
      cancel: 'キャンセル',
      save: '保存',
      cache: {
        purge: 'キャッシュを削除',
      },
    },
  },
  empty: {
    description: 'ナビゲーションは空です',
    cta: '最初の項目を作成',
  },
  popup: {
    navigation: {
      manage: {
        header: {
          LIST: 'すべてのナビゲーション',
          CREATE: '新しいナビゲーション',
          DELETE: '削除',
          ERROR: 'エラー',
          EDIT: '「{name}」を編集中',
        },
        button: {
          cancel: 'キャンセル',
          delete: '削除',
          save: '保存',
          edit: '編集',
          create: '作成',
          goBack: '戻る',
          purge: '読み取りキャッシュを削除',
        },
        table: {
          id: 'ID',
          name: '名前',
          locale: 'ロケール版',
          visibility: '表示状態',
          hasSelected: '{count} 件のエントリを選択中',
        },
        footer: {
          button: {
            purge: '削除',
          },
        },
        purge: {
          header:
            'API の読み取りキャッシュを削除します。下のナビゲーションの読み取りが、しばらくの間遅くなります。',
        },
        delete: {
          header: '次のナビゲーションを削除します:',
        },
        error: {
          header: 'エラーが発生しました :(',
          message: 'リクエストの処理中にエラーが発生しました。',
        },
        navigation: {
          visible: '表示',
          hidden: '非表示',
        },
      },
      form: {
        name: {
          label: '名前',
          placeholder: 'ナビゲーションの名前',
          validation: {
            name: {
              required: '名前は必須です',
              tooShort: '名前が短すぎます',
              alreadyUsed: 'この名前はすでに使われています',
            },
            visible: {
              required: '表示状態は必須です',
            },
          },
        },
        visible: {
          label: '表示状態',
          toggle: {
            visible: '表示',
            hidden: '非表示',
          },
        },
      },
    },
    item: {
      header: {
        view: 'ナビゲーション項目を表示',
        edit: 'ナビゲーション項目を編集',
        new: '新しいナビゲーション項目',
      },
      form: {
        title: {
          label: 'タイトル',
          autoSync: {
            label: '関連するエントリのフィールドから読み込む',
          },
          placeholder: '項目のタイトルを入力（空欄にすると関連するエントリから取得します）',
        },
        uiRouterKey: {
          label: 'UI ルーターキー',
          placeholder: '空欄の場合は「タイトル」から自動で作成されます',
        },
        uiRouter: {
          unableToRender:
            '使用できない文字が含まれているため、スラッグまたは UI ルーターキーを表示できません',
        },
        path: {
          label: 'URL',
          placeholder: 'この項目を識別する、一意な URL の一部',
          preview: 'プレビュー:',
          validation: {
            reserved: '値 "null" は予約されています。別のパスを選んでください。',
          },
        },
        externalPath: {
          label: '外部 URL',
          placeholder: '外部のリンク先',
          validation: {
            type: '正しい URL ではありません。',
          },
        },
        menuAttached: {
          label: 'メニューに追加',
          value: {
            yes: 'はい',
            no: 'いいえ',
          },
        },
        type: {
          label: 'ナビゲーション項目の種類',
          internal: {
            label: '内部リンク',
            source: 'URL の生成元: {value}',
          },
          external: {
            label: '外部リンク',
            description: '出力されるパス: {value}',
          },
          wrapper: {
            label: 'ラッパー要素',
          },
        },
        audience: {
          label: 'オーディエンス',
          placeholder: 'オーディエンスを選択...',
          empty: 'ほかにオーディエンスはありません',
        },
        relatedSection: {
          label: '関連付け先',
        },
        relatedType: {
          label: 'コンテンツタイプ',
          placeholder: 'コンテンツタイプを選択...',
          empty: '選択できるコンテンツタイプはありません',
        },
        related: {
          label: 'エントリ',
          placeholder: 'エントリを選択...',
          empty: '「{ contentTypeName }」に、ほかに選択できるエントリはありません',
        },
        i18n: {
          locale: {
            label: '内容のコピー元',
            placeholder: 'ロケール',
            button: 'コピー',
            error: {
              generic: '項目をコピーできません',
              unavailable: 'このロケール版はありません',
            },
          },
        },
        button: {
          create: '項目を作成',
          update: '項目を更新',
          restore: '項目を元に戻す',
          remove: '削除',
          save: '保存',
          cancel: 'キャンセル',
        },
      },
    },
  },
  notification: {
    navigation: {
      submit: 'ナビゲーションの変更を保存しました',
      error: 'パスが重複しています: 親「{ parentTitle }」の中のパス「{ path }」（対象の項目: { errorTitles }）',
      item: {
        relation: '関連付けたエントリが存在しません！',
        status: {
          draft: '下書き',
          published: '公開済み',
        },
      },
      update: {
        error: 'ナビゲーションを保存できません。開発者ツールを確認してください。',
      },
      reservedPath: 'パス "null" は予約されています。次の項目で変更してください: {titles}。',
    },
    error: {
      common: 'リクエストの処理中にエラーが発生しました。',
      customField: {
        type: 'カスタムフィールドの種類に対応していません',
        media: {
          missing: 'メディア入力のコンポーネントがありません',
        },
      },
      item: {
        relation: '一部の項目の関連付けが正しくありません',
        slug: '「{ query }」から有効な UI ルーターキー（スラッグ）を作成できません。受け取った値:「{ result }」',
      },
    },
  },
  pages: {
    auth: {
      noAccess: 'アクセス権がありません',
      not: {
        allowed: 'このページへのアクセス権がないようです...',
      },
    },
    main: {
      search: {
        placeholder: '入力すると検索を始めます...',
        subLabel: 'ENTER キーで次の項目を強調表示',
      },
      header: {
        localization: {
          select: {
            placeholder: 'ロケールを選択',
          },
        },
      },
    },
    settings: {
      title: 'ナビゲーションの設定',
      general: {
        title: '一般設定',
      },
      additional: {
        title: '追加の設定',
      },
      customFields: {
        title: 'カスタムフィールドの設定',
      },
      nameField: {
        title: 'コンテンツタイプの設定',
      },
      restoring: {
        title: '元に戻す',
      },
      section: {
        title: 'ナビゲーションプラグイン',
        subtitle: '設定',
      },
      header: {
        title: 'ナビゲーション',
        description: 'ナビゲーションプラグインを設定します',
      },
      form: {
        cascadeMenuAttached: {
          label: '「メニューに追加」を子項目にも適用',
          hint: '「メニューに追加」を子項目に適用したくない場合はオフにします',
        },
        preferCustomContentTypes: {
          label: 'API のコンテンツタイプを優先',
          hint: 'api:: または plugin:: で始まるコンテンツタイプだけを使う場合にオンにします',
        },
        contentTypes: {
          label: 'ナビゲーションを使うコンテンツタイプ',
          placeholder: '例: Pages、Posts',
          hint: '何も選択しない場合、どのコンテンツタイプでも使えません',
        },
        defaultContentType: {
          label: '既定のコンテンツタイプ',
          placeholder: '例: Pages、Posts',
          hint: '新しいナビゲーション項目を作成するときに、最初から選択されるコンテンツタイプ',
        },
        i18n: {
          label: 'i18n',
          hint: '国際化を有効にします',
          hintMissingDefaultLocale: '既定のロケールがありません！',
        },
        allowedLevels: {
          label: '許可する階層',
          placeholder: '例: 2',
          hint: '項目に「メニューに追加」を付けられる最大の階層',
        },
        audience: {
          label: 'オーディエンス',
          hint: 'オーディエンスのフィールドを有効にします',
        },
        nameField: {
          default: '既定',
          label: '名前のフィールド',
          placeholder: '1つ以上を選択するか、空欄のままにして既定値を使います',
          hint: '空欄の場合、名前のフィールドには "title"、"subject"、"name" の順で使われます',
          empty: 'このコンテンツタイプには文字列の属性がありません',
        },
        populate: {
          label: '展開するフィールド',
          placeholder: '1つ以上を選択するか、空欄のままにしてリレーションのフィールドを展開しません',
          hint: '選択したリレーションのフィールドは、API のレスポンスの中で展開されます',
          empty: 'このコンテンツタイプにはリレーションのフィールドがありません',
        },
        pathDefaultFields: {
          label: 'パスの既定のフィールド',
          placeholder: '1つ以上を選択するか、空欄のままにして ID を既定値にします',
          hint: '選択した属性の値が、内部パスの既定値になります',
          empty: 'このコンテンツタイプには使える属性がありません',
        },
        contentTypesSettings: {
          label: 'コンテンツタイプ',
          tooltip: 'コンテンツタイプごとの個別の設定',
          initializationWarning: {
            title: '警告',
            content:
              '- このコンテンツタイプはまだ初期化されていません。ビジュアルエディターで使うには、先に初期化してください。',
          },
        },
        customFields: {
          table: {
            confirmation: {
              header: 'カスタムフィールドの削除',
              message:
                'この操作を行うと、ナビゲーション項目からこのカスタムフィールドの値がすべて削除されます。',
              confirm: '続ける',
              error: 'カスタムフィールドの削除中にエラーが発生しました',
            },
            header: {
              name: '名前',
              label: 'ラベル',
              type: '種類',
              required: '必須',
            },
            footer: '新しいカスタムフィールドを作成',
            edit: 'カスタムフィールドを編集',
            enable: 'カスタムフィールドを有効にする',
            disable: 'カスタムフィールドを無効にする',
            remove: 'カスタムフィールドを削除',
            required: '必須',
            notRequired: '任意',
          },
          popup: {
            header: {
              edit: 'カスタムフィールドを編集',
              new: '新しいカスタムフィールドを追加',
            },
            name: {
              label: 'カスタムフィールドの名前',
              placeholder: 'example_name',
              description: 'カスタムフィールドの名前は一意にしてください',
              requiredError: '名前は必須です',
              noSpaceError: 'スペースは使えません',
            },
            label: {
              label: 'カスタムフィールドのラベル',
              placeholder: '例: ラベル',
              description: 'このラベルはナビゲーション項目のフォームに表示されます',
              requiredError: 'ラベルは必須です',
            },
            description: {
              label: 'カスタムフィールドの説明',
              placeholder: '例: 説明',
              description:
                'この説明は、フィールドの下にヒントや補足として表示されます',
            },
            placeholder: {
              label: 'カスタムフィールドのプレースホルダー',
              placeholder: '例: プレースホルダー',
              description:
                'このプレースホルダーは、入力する前のフィールドの中に表示されます',
            },
            type: {
              label: 'カスタムフィールドの種類',
              description: 'カスタムフィールドの種類によって、表示のされ方が決まります',
            },
            required: {
              label: '入力を必須にする',
              description: 'オンにしても、すでにあるナビゲーション項目は変わりません',
            },
            options: {
              label: '選択肢',
              description: '選択肢を ";" で区切って入力してください',
              requiredError: '選択肢を1つ以上入力してください',
            },
            multi: {
              label: '複数選択を有効にする',
              description: '1つだけ選ぶか、複数選べるかを決めます',
            },
          },
        },
      },
      actions: {
        submit: '設定を保存',
        restore: {
          label: '設定を元に戻す',
          confirmation: {
            header: '続けますか？',
            confirm: '元に戻す',
            description: 'プラグインの設定を plugins.js ファイルの内容に戻します。',
          },
          description:
            'プラグインの設定を元に戻すと、現在の設定は「plugins.js」ファイルに保存されている設定に置き換えられます。',
        },
        restart: {
          label: 'Strapi を再起動',
          alert: {
            title: 'Strapi の再起動が必要です',
            description:
              '設定を変更したため、反映するには Strapi アプリケーションの再起動が必要です。手動で再起動するか、下のボタンを使ってください。',
            close: '閉じる',
            cancel: 'キャンセル',
            reason: {
              I18N: '国際化（i18n）の変更が反映されます。',
              GRAPH_QL: 'GraphQL の変更が反映されます。',
              I18N_NAVIGATIONS_PRUNE: '使われなくなったロケールのナビゲーションが削除されます。',
            },
          },
        },
        disableI18n: {
          confirmation: {
            header: '国際化を無効にします',
            confirm: '理解しました',
            description: {
              line1:
                'ナビゲーションの国際化を無効にしようとしています。既定以外のロケールのナビゲーションは、このプラグインで表示も変更もできなくなります。',
              line2: 'ほかのロケールのナビゲーションを削除することもできます。',
              line3: 'ご注意ください！ 削除は元に戻せません',
            },
          },
          prune: {
            label: '使われなくなったナビゲーション',
            on: '削除する',
            off: '残す',
          },
        },
      },
      notification: {
        fetch: {
          error: '設定を取得できませんでした。再試行しています...',
        },
        submit: {
          success: '設定を更新しました',
          error: '設定を更新できませんでした',
        },
        restore: {
          success: '設定を元に戻しました',
          error: '設定を元に戻せませんでした',
        },
        restart: {
          success: 'アプリケーションを再起動しました',
          error: 'アプリケーションを再起動できませんでした。手動で再起動してください。',
        },
      },
    },
    view: {
      actions: {
        i18nCopyItems: {
          confirmation: {
            header: '確認',
            confirm: 'コピー',
            content: 'ナビゲーションの項目をコピーしますか？',
          },
        },
        changeLanguage: {
          confirmation: {
            header: '確認',
            confirm: '続ける',
            content: '保存していない変更があります。続けますか？',
          },
        },
      },
    },
  },
  components: {
    toggle: {
      enabled: '有効',
      disabled: '無効',
    },
    navigationItem: {
      action: {
        newItem: '子項目を追加',
        edit: '編集',
        view: '表示',
        restore: '元に戻す',
        remove: '削除',
      },
      badge: {
        removed: '削除済み',
        draft: '下書き',
        published: '公開済み',
      },
      related: {
        localeMissing: '（このロケール版はありません）',
      },
    },
    confirmation: {
      dialog: {
        button: {
          cancel: 'キャンセル',
          confirm: '確認',
        },
        description: '続けますか？',
        header: '確認',
      },
    },
    unsavedChanges: {
      dialog: {
        header: '確認',
        message: 'このページを離れますか？ 変更はすべて失われます。',
        button: {
          cancel: 'キャンセル',
          confirm: '確認',
        },
      },
    },
    notAccessPage: {
      back: 'ホームに戻る',
    },
  },
  view: {
    i18n: {
      fill: {
        option: '{locale} ロケール',
        cta: {
          header: 'または、ほかのロケールの内容で始める',
          button: 'コピー',
        },
      },
    },
  },
};

export default ja;
