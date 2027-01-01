Vue.component('simplert', {
    render: function (h) {
        var self = this;

        // Helper function to create icon elements
        var createIcon = function (iconType) {
            var iconClass = 'simplert__icon simplert__icon--' + iconType;
            var lineClass1 = 'simplert__line simplert__line--' + iconType;
            var lineClass2 = 'simplert__line simplert__line--' + iconType + (iconType === 'info' ? '-2' : '-2');

            return h('div', { class: iconClass }, [
                h('div', { class: lineClass1 }),
                h('div', { class: lineClass2 })
            ]);
        };

        // Create icon section
        var headerElements = [];

        if (this.showXclose) {
            headerElements.push(h('div', {
                class: 'simplert__x',
                on: { click: this.justCloseSimplert }
            }, ['\u2715'])); // ✕
        }

        if (this.useIcon) {
            var iconWrapper = [];
            if (this.type === 'info') {
                iconWrapper.push(createIcon('info'));
            }
            if (this.type === 'success') {
                iconWrapper.push(createIcon('success'));
            }
            if (this.type === 'warning') {
                iconWrapper.push(createIcon('warning'));
            }
            if (this.type === 'error') {
                iconWrapper.push(createIcon('error'));
            }
            if (this.customIconUrl !== '') {
                iconWrapper.push(h('div', { class: 'simplert__icon' }, [
                    h('img', { attrs: { src: this.customIconUrl } })
                ]));
            }
            headerElements.push(h('div', {}, iconWrapper));
        }

        headerElements.push(h('b', { class: 'simplert__title' }, this.title));

        // Create footer buttons
        var footerElements = [];

        if (this.useConfirmBtn && !this.hideAllButton) {
            footerElements.push(h('button', {
                attrs: { id: 'btnConfirm' },
                class: this.classBtnConfirm,
                on: { click: this.whenConfirm }
            }, this.customConfirmBtnText));
        }

        if (!this.hideAllButton) {
            footerElements.push(h('button', {
                attrs: { id: 'btnClose' },
                class: this.classBtnClose,
                on: { click: this.closeSimplert }
            }, this.customCloseBtnText));
        }

        // *** MODIFIED ***: message rendering logic enhanced to support messageRender, fallback, and sanitized HTML
        var messageContent;
        if (typeof this.messageRender === 'function') {
            messageContent = this.messageRender(h);
        } else if (typeof this.message === 'function') {
            messageContent = this.message(h);
        } else {
            if (this.allowHtml) {
                // sanitizeHTML is defined later in this component; use it if available
                var html = typeof this.message === 'string' ? this.sanitizeHTML(this.message) : '';
                messageContent = h('div', { domProps: { innerHTML: html } });
            } else {
                messageContent = h('div', { domProps: { textContent: this.message } });
            }
        }

        // Main component structure
        return h('div', {
            class: ['simplert', this.classSimplert].filter(Boolean).join(' '),
            attrs: { role: 'modal' },
            on: { click: this.closeOverlay }
        }, [
            h('div', {
                class: ['simplert__content', this.classContent].filter(Boolean).join(' ')
            }, [
                h('div', { class: 'simplert__header' }, headerElements),
                h('div', { class: 'simplert__body' }, [
                    messageContent
                ]),
                h('div', { class: 'simplert__footer' }, footerElements)
            ])
        ]);
    },
    data: function () {
        return {
            DEFAULT_TYPE: 'info',
            DEFAULT_BTN_CLOSE_TEXT: 'Close',
            DEFAULT_BTN_CONFIRM_TEXT: 'Confirm',
            INVALID_TYPE: 'INVALID_TYPE',
            // hide/show alert
            showSimplert: false,
            // basic setup
            title: '',
            message: '',
            messageRender: null, // *** MODIFIED ***: support pre-compiled vnode render function
            type: this.DEFAULT_TYPE, // info (default), success, warning, error
            customClass: '',
            customIconUrl: '',
            // HTML support
            allowHtml: true,
            // open event
            onOpen: null,
            // close button
            customCloseBtnText: this.DEFAULT_BTN_CLOSE_TEXT,
            customCloseBtnClass: '',
            onClose: null,
            // confirm button
            useConfirmBtn: false,
            customConfirmBtnText: this.DEFAULT_BTN_CONFIRM_TEXT,
            customConfirmBtnClass: '',
            onConfirm: null,
            // disabled overlay
            disableOverlayClick: false,
            hideAllButton: false,
            // x close
            showXclose: false
        }
    },
    computed: {
        classSimplert: function () {
            var clasz = this.customClass
            if (this.showSimplert) {
                clasz = this.customClass + ' simplert--shown'
            }
            return clasz
        },

        classContent: function () {
            var clasz = ''
            if (this.useRadius) {
                clasz = 'simplert__content--radius'
            }
            return clasz
        },

        classBtnClose: function () {
            var clasz = 'simplert__close'
            if (this.useRadius) {
                clasz = 'simplert__close simplert__close--radius'
            }
            if (this.customCloseBtnClass) {
                clasz = this.customCloseBtnClass
            }
            return clasz
        },

        classBtnConfirm: function () {
            var clasz = 'simplert__confirm'
            if (this.useRadius) {
                clasz = 'simplert__confirm simplert__confirm--radius'
            }
            if (this.customConfirmBtnClass) {
                clasz = this.customConfirmBtnClass
            }
            return clasz
        }
    },
    methods: {
        justCloseSimplert: function () {
            this.showSimplert = false
        },

        closeOverlay: function (e) {
            var _self = this
            if (e.target.className.indexOf('simplert--shown') > 0 && !_self.disableOverlayClick) {
                _self.showSimplert = false
            }
        },

        whenConfirm: function (e) {
            var _self = this
            e.preventDefault()

            _self.showSimplert = false

            if (_self.onConfirm !== null) {
                _self.onConfirm()
            }
        },

        closeSimplert: function (e) {
            var _self = this
            e.preventDefault()

            _self.showSimplert = false

            if (_self.onClose !== null) {
                _self.onClose()
            }
        },

        openSimplert: function (obj) {
            var _self = this

            if (typeof obj !== 'undefined') {
                _self.showSimplert = true
                _self.title = obj.title

                if (typeof obj.message !== 'undefined') {
                    _self.message = obj.message
                } else {
                    _self.message = ''
                }

                // Support for pre-compiled render function
                if (typeof obj.messageRender !== 'undefined') {
                    _self.messageRender = obj.messageRender
                } else {
                    _self.messageRender = null
                }

                if (typeof obj.type !== 'undefined') {
                    _self.type = obj.type
                } else {
                    _self.type = _self.DEFAULT_TYPE
                }

                if (typeof obj.customClass !== 'undefined') {
                    _self.customClass = obj.customClass
                } else {
                    _self.customClass = ''
                }

                if (typeof obj.customIconUrl !== 'undefined' && obj.customCloseBtnText !== '') {
                    _self.customIconUrl = obj.customIconUrl
                    _self.type = _self.INVALID_TYPE
                } else {
                    _self.customIconUrl = ''
                }

                // close button setup
                if (typeof obj.customCloseBtnText !== 'undefined' && obj.customCloseBtnText !== '') {
                    _self.customCloseBtnText = obj.customCloseBtnText
                } else {
                    _self.customCloseBtnText = _self.DEFAULT_BTN_CLOSE_TEXT
                }

                if (typeof obj.customCloseBtnClass !== 'undefined') {
                    _self.customCloseBtnClass = obj.customCloseBtnClass
                } else {
                    _self.customCloseBtnClass = ''
                }

                if (typeof obj.onClose !== 'undefined' && obj.onClose !== null) {
                    _self.onClose = obj.onClose
                } else {
                    _self.onClose = null
                }

                // confirm button setup
                if (typeof obj.useConfirmBtn !== 'undefined') {
                    _self.useConfirmBtn = obj.useConfirmBtn
                } else {
                    _self.useConfirmBtn = false
                }

                if (typeof obj.customConfirmBtnText !== 'undefined' && obj.customConfirmBtnText !== '') {
                    _self.customConfirmBtnText = obj.customConfirmBtnText
                } else {
                    _self.customConfirmBtnText = _self.DEFAULT_BTN_CONFIRM_TEXT
                }


                if (typeof obj.customConfirmBtnClass !== 'undefined') {
                    _self.customConfirmBtnClass = obj.customConfirmBtnClass
                } else {
                    _self.customConfirmBtnClass = ''
                }

                if (typeof obj.onConfirm !== 'undefined' && obj.onConfirm !== null) {
                    _self.onConfirm = obj.onConfirm
                } else {
                    _self.onConfirm = null
                }

                if (typeof obj.disableOverlayClick !== 'undefined') {
                    _self.disableOverlayClick = obj.disableOverlayClick
                } else {
                    _self.disableOverlayClick = false
                }

                if (typeof obj.hideAllButton !== 'undefined') {
                    _self.hideAllButton = obj.hideAllButton
                } else {
                    _self.hideAllButton = false
                }

                if (typeof obj.showXclose !== 'undefined') {
                    _self.showXclose = obj.showXclose
                } else {
                    _self.showXclose = false
                }

                if (typeof obj.onOpen !== 'undefined') {
                    _self.onOpen = obj.onOpen
                } else {
                    _self.onOpen = null
                }

                if (_self.onOpen !== null) {
                    _self.onOpen()
                }
            }
        },

        // sanitize HTML helper (unchanged)
        sanitizeHTML: function (html) {
            var temp = document.createElement('div')
            temp.innerHTML = html

            // Allowed tags whitelist for security
            var allowedTags = ['div', 'br', 'img', 'b', 'strong', 'i', 'em', 'p', 'span']
            var allowedAttributes = {
                'img': ['src', 'alt', 'class'],
                'div': ['class'],
                'span': ['class'],
                'p': ['class']
            }

            // Function to sanitize element recursively
            var sanitizeElement = function (element) {
                var tagName = element.tagName.toLowerCase()

                // Remove script tags and other dangerous elements
                if (['script', 'style', 'link', 'meta', 'iframe', 'object', 'embed'].indexOf(tagName) !== -1) {
                    element.parentNode.removeChild(element)
                    return
                }

                // Remove not allowed tags but keep content
                if (allowedTags.indexOf(tagName) === -1) {
                    var parent = element.parentNode
                    while (element.firstChild) {
                        parent.insertBefore(element.firstChild, element)
                    }
                    parent.removeChild(element)
                    return
                }

                // Clean attributes
                var attr;
                var attrs = Array.prototype.slice.call(element.attributes)
                for (var i = 0; i < attrs.length; i++) {
                    attr = attrs[i]
                    if (!allowedAttributes[tagName] || allowedAttributes[tagName].indexOf(attr.name) === -1) {
                        element.removeAttribute(attr.name)
                    }
                }

                // Recurse children
                var children = element.children
                for (var j = 0; j < children.length; j++) {
                    sanitizeElement(children[j])
                }
            }

            // Sanitize all elements
            var elements = Array.prototype.slice.call(temp.children)
            for (var k = 0; k < elements.length; k++) {
                sanitizeElement(elements[k])
            }

            return temp.innerHTML
        }
    }
})
