/// Every text of the app. The raw value is the key in `Resources/<language>.lproj/Localizable.strings`;
/// `StringsTests` makes sure that no language misses one.
public enum L10nKey: String, CaseIterable, Sendable {
    case tabMyId, tabTryOn, tabSize
    case welcomeTagline, welcomeSubtitle, welcomeButton
    case measStep, measTitle, measSubtitle, measFirstName, measFirstNamePlaceholder, measBust, measWaist, measHips,
        measHeight, measShoulder, measArmLength, measOptional, measBodyRatio, measLongerTorso, measEqual,
        measLongerLegs, measStyleTags, measContinue, measExample, measErrRequired, measErrNotNumber, measErrRange,
        measErrSummary, measEditStep, measEditSubtitle, measSave
    case photosStep, photosTitle, photosSubtitle, photosGuideTitle, photosGuide1, photosGuide2, photosGuide3,
        photosCreate, photosCreating, photosSkip, photosFront, photosSide, photosBack, photosManageSubtitle,
        photosRemove, photosSaveFailed, photosPickFailed
    case createdCongrats, createdTitle, createdSub, createdDescription, createdStart, createdFailed, createdExists
    case homeQuickActions, homeTryOnLook, homeCheckSize, homeShareId, homeBodyProfile, homeUnit, homePhotos,
        homeUploaded, homeGreeting
    case tryonTitle, tryonSubtitle, tryonClothingItem, tryonUrlPlaceholder, tryonOr, tryonUploadGarment,
        tryonCategory, tryonGenerate, tryonGenerating, tryonLoadingNote, tryonHowItWorks, tryonHow1, tryonHow2,
        tryonHow3, tryonResult, tryonSave, tryonShare, tryonShop, tryonTryAnother, tryonPermissionNeeded,
        tryonPermissionMsg, tryonAddClothing, tryonAddClothingMsg, tryonNoModelPhoto, tryonNoModelPhotoMsg,
        tryonModelPhoto, tryonAddModelPhoto, tryonInvalidUrl, tryonInvalidUrlMsg, tryonCatTops, tryonCatBottoms,
        tryonCatDresses, tryonCatOuterwear, tryonFailedTitle, tryonErrNotConfigured, tryonErrNetwork,
        tryonErrUnconfirmed, tryonErrServer, tryonErrFailed, tryonErrTimeout, tryonConsentTitle, tryonConsentBody,
        tryonConsentAgree, tryonConsentDecline, tryonSaved, tryonSavedShort, tryonSaveFailed,
        tryonErrRateLimited, tryonErrDailyLimit, tryonErrBusy, tryonErrImageTooLarge, tryonErrInvalidImage,
        tryonErrNoProductImage, tryonUnavailableTitle, tryonResuming, tryonPendingTitle, tryonPendingMsg,
        tryonPendingContinue, tryonPendingDiscard, tryonAiLabel, tryonAiNote, tryonNotInHistory, tryonImageFailed
    case sizeTitle, sizeSubtitle, sizeChart, sizeRecommendedSize, sizeYourMeasurements,
        sizeSizeHeader, sizeBustHeader, sizeWaistHeader, sizeHipsHeader, sizeNoteWithin, sizeNoteAbove,
        sizeNoteBelow, sizeStandardName, sizeManageCharts, sizeOutAbove, sizeOutBelow,
        sizeDisclaimer
    case settingsYourFashionId, settingsCopyId, settingsAccount, settingsEditMeasurements, settingsManagePhotos,
        settingsExportData, settingsPreferences, settingsMeasurementUnits, settingsAbout, settingsPrivacy,
        settingsTerms, settingsVersion, settingsLanguage, settingsDeleteAccount,
        settingsDeleteMessage, settingsDeleteConfirm, settingsCopied, settingsTryonConsent, settingsConsentGranted,
        settingsConsentNotGranted, settingsConsentRevokeTitle, settingsConsentRevokeMsg, settingsConsentRevoke, settingsDataNote, settingsTitle
    case commonCancel, commonClose, commonError, commonRetry, commonDelete,
        commonOpenSettings, commonLinkFailed, commonDiscardTitle, commonDiscardMsg, commonDiscard, commonKeepEditing,
        commonDone
    case unitImperial, unitMetric
    case styleCasual, styleMinimalist, styleBold, styleRomantic, styleFormal, styleStreetwear
    case shareSubtitle, shareButton, shareMessage
    case loadErrorTitle, loadErrorMsg, loadStartOver
    case reportButton, reportTitle, reportIntro, reportInappropriate, reportWrongBody, reportOffensive, reportOther,
        reportComment, reportSubmit, reportSending, reportDone, reportFailed
    case historyLabel, historySubtitle, historyEmpty, historyLoadFailed, historyDeleteTitle, historyDeleteMsg
    case chartsLabel, chartsSubtitle, chartsEmpty, chartsAdd, chartsNewTitle, chartsEditTitle, chartsName,
        chartsNamePlaceholder, chartsUnitHint, chartsRowHint, chartsSize, chartsSizePlaceholder, chartsMin,
        chartsMax, chartsAddRow, chartsRemoveRow, chartsSave, chartsRowCount, chartsDeleteTitle, chartsDeleteMsg,
        chartsLimit, chartsLoadFailed, chartsSaveFailed, chartsErrTooLong, chartsErrMinAboveMax, chartsErrNoRows,
        chartsErrTooManyRows, chartsErrNoRanges
}
